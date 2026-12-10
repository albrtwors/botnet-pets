"""Auth decorators: session token + initData on every protected endpoint."""
from __future__ import annotations

import hmac
from functools import wraps

from flask import current_app, g, request

from security.initdata import TelegramIdentity, validate_init_data
from security.session import verify_session
from utils.errors import ApiError


def _raw_init_data() -> str:
    return (
        request.headers.get("X-Telegram-Init-Data")
        or request.headers.get("X-Init-Data")
        or ""
    )


def require_auth(fn):
    """Validate the signed session *and* the Telegram initData signature.

    Never trust a user id sent in a JSON body. Everything is derived from the
    verified Telegram identity and the server-side user row.
    """

    @wraps(fn)
    def wrapper(*args, **kwargs):
        auth_header = request.headers.get("Authorization", "")
        if not auth_header.startswith("Bearer "):
            raise ApiError("Falta el token de sesión.", 401, "missing_session")
        token = auth_header[7:].strip()

        session = verify_session(token)
        identity: TelegramIdentity = validate_init_data(_raw_init_data())

        if str(session.get("tg")) != str(identity.telegram_id):
            raise ApiError(
                "La sesión no pertenece a esta cuenta de Telegram.",
                401,
                "identity_mismatch",
            )

        g.user_id = int(session["uid"])
        g.telegram = identity
        g.init_data_hash = identity.raw_hash
        return fn(*args, **kwargs)

    return wrapper


def require_admin(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        expected = current_app.config.get("WITHDRAW_ADMIN_KEY") or ""
        supplied = request.headers.get("X-Admin-Key", "")
        if not expected or not hmac.compare_digest(expected, supplied):
            raise ApiError("No autorizado.", 403, "admin_forbidden")
        return fn(*args, **kwargs)

    return wrapper
