from __future__ import annotations

from flask import Blueprint, current_app, jsonify

from models import db
from security.initdata import BOT_TOKEN_RE
from utils.timeutil import now

bp = Blueprint("health", __name__)


@bp.get("/health")
def health():
    database_ok = False
    try:
        db.scalar("SELECT 1")
        database_ok = True
    except Exception:  # pragma: no cover
        current_app.logger.exception("health db check failed")

    # Safe deployment diagnostics: the bot id is public, the token never is.
    token = str(current_app.config.get("TELEGRAM_BOT_TOKEN") or "")
    token_format_ok = bool(BOT_TOKEN_RE.match(token))
    telegram = {
        "token_configured": bool(token),
        "token_format_ok": token_format_ok,
        "bot_id": int(token.split(":", 1)[0]) if token_format_ok else None,
        "bot_username": current_app.config.get("TELEGRAM_BOT_USERNAME"),
        "initdata_fields_hashed": "all except hash (includes signature)",
    }

    return jsonify(
        {
            "ok": database_ok,
            "env": current_app.config.get("ENV"),
            "db": database_ok,
            "server_time": now(),
            "version": "1.0.2",
            "telegram": telegram,
            "ads": {
                "enabled": bool(current_app.config.get("ADS_ENABLED")),
                "provider": current_app.config.get("ADS_PROVIDER"),
                "simulated": bool(current_app.config.get("ADS_SIMULATED")),
                "postback_configured": bool(
                    current_app.config.get("ADS_POSTBACK_SECRET")
                ),
                "require_postback": bool(
                    current_app.config.get("ADS_REQUIRE_POSTBACK")
                ),
            },
        }
    ), (200 if database_ok else 503)
