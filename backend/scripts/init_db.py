"""Create/upgrade the database schema.

Local:      python scripts/init_db.py
Production: TURSO_DATABASE_URL=libsql://... TURSO_AUTH_TOKEN=... python scripts/init_db.py
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app import create_app  # noqa: E402
from models import db  # noqa: E402


def main() -> None:
    app = create_app()
    with app.app_context():
        db.execute(
            "CREATE TABLE IF NOT EXISTS schema_migrations("
            "version TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)"
        )
        applied = db.apply_migrations()
        print(f"Applied {applied} migration(s).")
        tables = db.query(
            "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"
        )
        print("Tables:", ", ".join(row["name"] for row in tables))


if __name__ == "__main__":
    main()
