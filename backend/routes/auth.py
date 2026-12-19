from __future__ import annotations

from flask import Blueprint, current_app, jsonify, request

from routes.helpers import body
from security.initdata import validate_init_data
from security.rate_limit import rate_limit
from security.session import issue_session
from services import users as users_service
from utils.timeutil import now

bp = Blueprint("auth", __name__)


@bp.post("/auth/telegram")
@rate_limit("auth", 30, 60)
def telegram_auth():
    raw = (
        request.headers.get("X-Telegram-Init-Data")
        or request.headers.get("X-Init-Data")
        or body().get("initData")
        or ""
    )
    identity = validate_init_data(raw)
    data = body()
    start_param = data.get("start_param") or identity.start_param
    ts = now()
    user, is_new = users_service.ensure_user(identity, start_param, ts)
    token = issue_session(int(user["id"]), identity.telegram_id)
    # build_me() marks last_seen_at and refreshes next_alert_at lazily.
    return jsonify(
        {
            "token": token,
            "is_new": is_new,
            "is_dev": identity.is_dev,
            "me": users_service.build_me(int(user["id"]), ts),
        }
    )


@bp.get("/config")
def public_config():
    from config import Config
    from services.content import public_content

    return jsonify(
        {
            "config": {**public_content(), "app": Config.as_public_dict()},
            "server_time": now(),
            "env": current_app.config.get("ENV"),
        }
    )
