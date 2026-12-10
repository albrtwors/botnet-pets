"""Idempotency-Key support for money-moving endpoints.

The client generates a UUID per user action. Replaying the same key returns
the original response instead of charging/claiming twice.
"""
from __future__ import annotations

import json
from functools import wraps
from typing import Any, Callable

from flask import g, jsonify, request

from models import db
from utils.errors import ApiError
from utils.timeutil import now


def _read_key() -> str:
    key = request.headers.get("Idempotency-Key", "").strip()
    if not key:
        raise ApiError(
            "Falta el header Idempotency-Key para esta operación.",
            400,
            "missing_idempotency_key",
        )
    if len(key) < 8 or len(key) > 128:
        raise ApiError("Idempotency-Key inválida.", 400, "invalid_idempotency_key")
    return key


def get_stored(user_id: int, key: str) -> tuple[dict, int] | None:
    row = db.query_one(
        "SELECT response_json, status_code FROM idempotency_keys WHERE user_id=? AND key=?",
        (user_id, key),
    )
    if not row:
        return None
    return json.loads(row["response_json"]), int(row["status_code"])


def store(user_id: int, key: str, endpoint: str, payload: Any, status_code: int) -> None:
    try:
        encoded = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    except (TypeError, ValueError):
        return
    db.execute(
        "INSERT OR IGNORE INTO idempotency_keys"
        "(user_id, key, endpoint, response_json, status_code, created_at) "
        "VALUES (?, ?, ?, ?, ?, ?)",
        (user_id, key, endpoint, encoded, status_code, now()),
    )


def idempotent(fn: Callable):
    """Store successful JSON responses under the request's Idempotency-Key."""

    @wraps(fn)
    def wrapper(*args, **kwargs):
        key = _read_key()
        user_id = int(g.user_id)
        endpoint = f"{request.method} {request.path}"
        existing = get_stored(user_id, key)
        if existing:
            payload, status = existing
            response = jsonify(payload)
            response.status_code = status
            response.headers["Idempotent-Replayed"] = "true"
            return response

        result = fn(*args, **kwargs)
        status = 200
        payload: Any = result
        if isinstance(result, tuple):
            payload, status = result[0], int(result[1])
        # Only cache successful business responses.
        if isinstance(payload, dict) and status < 500:
            store(user_id, key, endpoint, payload, status)
        return result

    return wrapper
