"""Telegram Mini App initData verification (HMAC-SHA256)."""
from __future__ import annotations

import hashlib
import hmac
import json
import re
import time
from dataclasses import dataclass
from urllib.parse import parse_qsl

from flask import current_app

from utils.errors import ApiError

# BotFather tokens look like 123456789:AAH... (35+ url-safe chars after ':').
BOT_TOKEN_RE = re.compile(r"^\d{5,}:[A-Za-z0-9_-]{25,}$")


@dataclass
class TelegramIdentity:
    telegram_id: int
    username: str | None
    first_name: str
    last_name: str | None
    photo_url: str | None
    language_code: str | None
    is_premium: bool
    start_param: str | None
    auth_date: int
    raw_hash: str
    is_dev: bool = False

    def as_dict(self) -> dict:
        return {
            "telegram_id": str(self.telegram_id),
            "username": self.username,
            "first_name": self.first_name,
            "last_name": self.last_name,
            "photo_url": self.photo_url,
            "language_code": self.language_code,
            "is_premium": 1 if self.is_premium else 0,
            "start_param": self.start_param,
        }


def _parse_user(raw_user: str) -> dict:
    try:
        data = json.loads(raw_user)
    except (TypeError, ValueError) as exc:
        raise ApiError("initData contiene un usuario inválido.", 401, "invalid_initdata") from exc
    if not isinstance(data, dict) or not data.get("id"):
        raise ApiError("initData no contiene un usuario.", 401, "invalid_initdata")
    return data


def validate_init_data(raw: str) -> TelegramIdentity:
    """Validate the cryptographic signature and freshness of initData.

    Telegram computes:
        secret = HMAC_SHA256(key="WebAppData", msg=bot_token)
        hash   = HMAC_SHA256(key=secret, msg=data_check_string)
    where data_check_string includes every field except `hash` (including the
    newer `signature` field; only the Ed25519 third-party check excludes it).
    """
    if not raw or not isinstance(raw, str):
        raise ApiError("Falta la firma initData de Telegram.", 401, "missing_initdata")

    cfg = current_app.config

    if raw.startswith("dev:"):
        if not cfg.get("ALLOW_DEV_AUTH"):
            raise ApiError("Autenticación de desarrollo deshabilitada.", 401, "dev_auth_disabled")
        parts = raw.split(":", 3)
        if len(parts) < 2 or not parts[1].isdigit():
            raise ApiError("Formato dev inválido. Usa dev:<telegram_id>:<nombre>.", 401)
        user_id = int(parts[1])
        username = parts[2] if len(parts) > 2 and parts[2] else None
        first_name = parts[3] if len(parts) > 3 and parts[3] else (username or f"Rider {user_id}")
        return TelegramIdentity(
            telegram_id=user_id,
            username=username,
            first_name=first_name,
            last_name=None,
            photo_url=None,
            language_code="es",
            is_premium=False,
            start_param=None,
            auth_date=int(time.time()),
            raw_hash="dev",
            is_dev=True,
        )

    bot_token = cfg.get("TELEGRAM_BOT_TOKEN") or ""
    if not bot_token:
        raise ApiError(
            "El servidor no tiene TELEGRAM_BOT_TOKEN configurado.",
            500,
            "server_misconfigured",
        )
    if not BOT_TOKEN_RE.match(bot_token):
        raise ApiError(
            "TELEGRAM_BOT_TOKEN no tiene el formato de un token de BotFather "
            "(revisa espacios, comillas o que no sea el token de otro bot).",
            500,
            "server_misconfigured",
        )

    try:
        pairs = parse_qsl(raw, keep_blank_values=True, strict_parsing=False)
    except ValueError as exc:
        raise ApiError("initData mal formado.", 401, "invalid_initdata") from exc

    data: dict[str, str] = {}
    for key, value in pairs:
        data[key] = value

    received_hash = data.pop("hash", "")
    # Do NOT remove `signature`: Telegram's bot-token HMAC covers every field
    # except `hash`, including the newer Ed25519 `signature` field. Only the
    # third-party Ed25519 check excludes it (and uses a different string).
    if not received_hash:
        raise ApiError("initData no incluye hash.", 401, "invalid_initdata")

    data_check_string = "\n".join(f"{key}={value}" for key, value in sorted(data.items()))
    secret_key = hmac.new(b"WebAppData", bot_token.encode(), hashlib.sha256).digest()
    computed = hmac.new(secret_key, data_check_string.encode(), hashlib.sha256).hexdigest()

    if not hmac.compare_digest(computed, received_hash):
        current_app.logger.warning(
            "initData HMAC mismatch (fields=%s, signature=%s, auth_date=%s). "
            "Usually TELEGRAM_BOT_TOKEN does not belong to the bot that opened the Mini App.",
            ",".join(sorted(data.keys())),
            "present" if "signature" in data else "absent",
            data.get("auth_date", "?"),
        )
        raise ApiError("Firma initData inválida.", 401, "invalid_signature")

    try:
        auth_date = int(data.get("auth_date", "0"))
    except ValueError as exc:
        raise ApiError("auth_date inválido.", 401, "invalid_initdata") from exc

    max_age = int(cfg.get("INITDATA_MAX_AGE", 86400))
    current = int(time.time())
    if auth_date <= 0 or auth_date > current + 300:
        raise ApiError("Fecha de autenticación inválida.", 401, "invalid_auth_date")
    if current - auth_date > max_age:
        raise ApiError(
            "La sesión de Telegram expiró. Vuelve a abrir la Mini App.",
            401,
            "expired_initdata",
        )

    user = _parse_user(data.get("user", ""))

    return TelegramIdentity(
        telegram_id=int(user["id"]),
        username=user.get("username"),
        first_name=user.get("first_name") or "Rider",
        last_name=user.get("last_name"),
        photo_url=user.get("photo_url"),
        language_code=user.get("language_code"),
        is_premium=bool(user.get("is_premium")),
        start_param=data.get("start_param"),
        auth_date=auth_date,
        raw_hash=received_hash,
    )
