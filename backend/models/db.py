"""Small DB helper built on top of the libsql (Turso) driver.

The driver returns tuples and does not support sqlite3.Row, so we turn every
cursor into a list of dicts using cursor.description.

Writes are kept small: the lazy economy engine aggregates bot updates with a
single executemany() and updates the user row once per request.
"""
from __future__ import annotations

import os
import threading
from pathlib import Path
from typing import Any, Iterable, Sequence

import libsql
from flask import current_app, g

_local_connections: dict[str, Any] = {}
_local_lock = threading.Lock()


def _connect() -> Any:
    cfg = current_app.config
    url: str = cfg["TURSO_DATABASE_URL"]
    token: str = cfg.get("TURSO_AUTH_TOKEN") or ""

    if url.startswith("file:"):
        path = Path(url[5:])
        if not path.is_absolute():
            # Resolve relative to the project root (parent of backend/).
            path = (Path(current_app.root_path).parent / path).resolve()
        path.parent.mkdir(parents=True, exist_ok=True)
        url = f"file:{path}"
        key = url
    else:
        key = url

    # Reuse local connections (fast); remote libsql connections are cheap to
    # create and are closed at request teardown.
    if url.startswith("file:"):
        with _local_lock:
            conn = _local_connections.get(key)
            if conn is None:
                conn = libsql.connect(database=url)
                try:
                    conn.autocommit = True
                except Exception:  # pragma: no cover - older drivers
                    pass
                _local_connections[key] = conn
            return conn

    conn = libsql.connect(database=url, auth_token=token)
    try:
        conn.autocommit = True
    except Exception:  # pragma: no cover - older drivers
        pass
    return conn


def get_db() -> Any:
    if "db" not in g:
        g.db = _connect()
        g.db_is_local = current_app.config["TURSO_DATABASE_URL"].startswith("file:")
    return g.db


def close_db(exc: BaseException | None = None) -> None:
    conn = g.pop("db", None)
    local = g.pop("db_is_local", True)
    if conn is not None and not local:
        try:
            conn.close()
        except Exception:  # pragma: no cover - best effort
            pass


def _rows(cursor: Any) -> list[dict[str, Any]]:
    description = cursor.description or []
    columns = [col[0] for col in description]
    return [dict(zip(columns, row)) for row in cursor.fetchall()]


def query(sql: str, params: Sequence[Any] = ()) -> list[dict[str, Any]]:
    return _rows(get_db().execute(sql, tuple(params)))


def query_one(sql: str, params: Sequence[Any] = ()) -> dict[str, Any] | None:
    rows = query(sql, params)
    return rows[0] if rows else None


def scalar(sql: str, params: Sequence[Any] = ()) -> Any:
    cursor = get_db().execute(sql, tuple(params))
    row = cursor.fetchone()
    return row[0] if row else None


def execute(sql: str, params: Sequence[Any] = ()) -> Any:
    return get_db().execute(sql, tuple(params))


def execute_many(sql: str, params: Iterable[Sequence[Any]]) -> None:
    get_db().executemany(sql, [tuple(p) for p in params])


def insert(sql: str, params: Sequence[Any] = ()) -> int:
    cursor = execute(sql, params)
    return int(cursor.lastrowid or 0)


def apply_migrations() -> int:
    """Run every migrations/*.sql file once, in lexical order."""
    migrations_dir = Path(current_app.root_path) / "migrations"
    files = sorted(migrations_dir.glob("*.sql"))
    applied = 0
    for path in files:
        version = path.name
        exists = scalar(
            "SELECT 1 FROM schema_migrations WHERE version = ?", (version,)
        )
        if exists:
            continue
        sql = path.read_text(encoding="utf-8")
        conn = get_db()
        # executescript is supported by libsql for local and remote databases.
        conn.executescript(sql)
        conn.execute(
            "INSERT OR IGNORE INTO schema_migrations(version, applied_at) "
            "VALUES (?, strftime('%s','now'))",
            (version,),
        )
        if not current_app.config["TURSO_DATABASE_URL"].startswith("file:"):
            conn.commit()
        applied += 1
    return applied
