"""Internal notification endpoints (cron-driven, serverless-safe).

Protected by NOTIFY_CRON_SECRET. These endpoints are meant to be called by an
external scheduler (Vercel Cron, GitHub Actions, cron-job.org, etc.) because
Vercel cannot run resident workers.
"""
from __future__ import annotations

import hmac

from flask import Blueprint, current_app, jsonify, request

from routes.helpers import body
from services.telegram_notifier import broadcast as do_broadcast
from services.telegram_notifier import notify_tick
from services.notification_schedule import refresh_user_alert
from utils.errors import ApiError

bp = Blueprint("notifications", __name__)


def _require_secret() -> None:
    secret = str(current_app.config.get("NOTIFY_CRON_SECRET") or "")
    if not secret:
        raise ApiError("NOTIFY_CRON_SECRET no está configurado.", 503, "notify_not_configured")
    provided = ""
    auth = request.headers.get("Authorization", "")
    if auth.lower().startswith("bearer "):
        provided = auth[7:].strip()
    if not provided:
        provided = str(request.args.get("secret") or "")
    if not provided or not hmac.compare_digest(provided, secret):
        raise ApiError("No autorizado.", 401, "unauthorized")


@bp.post("/internal/notify-tick")
def internal_notify_tick():
    _require_secret()
    data = body()
    limit = data.get("limit") or request.args.get("limit")
    try:
        limit_int = int(limit) if limit is not None else None
    except Exception:
        limit_int = None
    result = notify_tick(limit=limit_int)
    return jsonify(result)


@bp.post("/internal/broadcast")
def internal_broadcast():
    _require_secret()
    data = body()
    text = str(data.get("text") or "")
    limit = int(data.get("limit") or 50)
    offset = int(data.get("offset") or 0)
    result = do_broadcast(text, limit=limit, offset=offset)
    status = 200 if result.get("ok") else 400
    return jsonify(result), status
