"""Signed session tokens issued after a valid initData handshake."""
from __future__ import annotations

import hashlib

from flask import current_app
from itsdangerous import BadSignature, SignatureExpired, URLSafeTimedSerializer

from utils.errors import ApiError

SALT = "botnet-pets-session-v1"


def _serializer() -> URLSafeTimedSerializer:
    return URLSafeTimedSerializer(
        current_app.config["SESSION_SECRET"],
        salt=SALT,
        signer_kwargs={"digest_method": hashlib.sha256},
    )


def issue_session(user_id: int, telegram_id: int) -> str:
    return _serializer().dumps({"uid": user_id, "tg": telegram_id})


def verify_session(token: str) -> dict:
    try:
        payload = _serializer().loads(
            token, max_age=int(current_app.config.get("SESSION_TTL", 604800))
        )
    except SignatureExpired as exc:
        raise ApiError("Sesión expirada. Vuelve a abrir la Mini App.", 401, "expired_session") from exc
    except (BadSignature, TypeError, ValueError) as exc:
        raise ApiError("Sesión inválida.", 401, "invalid_session") from exc
    if not isinstance(payload, dict) or "uid" not in payload:
        raise ApiError("Sesión inválida.", 401, "invalid_session")
    return payload
