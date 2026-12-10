from __future__ import annotations

import hmac

from flask import Blueprint, current_app, jsonify, request

from services import stars as stars_service
from utils.timeutil import now

bp = Blueprint("webhooks", __name__)


@bp.post("/telegram/webhook")
def telegram_webhook():
    expected = current_app.config.get("TELEGRAM_WEBHOOK_SECRET") or ""
    supplied = request.headers.get("X-Telegram-Bot-Api-Secret-Token", "")
    if expected and not hmac.compare_digest(expected, supplied):
        return jsonify({"ok": False, "error": "forbidden"}), 403
    if not expected and current_app.config.get("IS_PRODUCTION"):
        return jsonify({"ok": False, "error": "webhook_not_configured"}), 500
    update = request.get_json(silent=True) or {}

    query = update.get("pre_checkout_query")
    if query:
        try:
            stars_service.answer_pre_checkout(str(query.get("id")), True)
        except Exception:  # pragma: no cover - rely on Telegram retry
            current_app.logger.exception("pre_checkout answer failed")
            return jsonify({"ok": False}), 500
        return jsonify({"ok": True})

    try:
        result = stars_service.handle_successful_payment(update, now())
    except Exception:  # pragma: no cover - Telegram will retry
        current_app.logger.exception("successful_payment processing failed")
        return jsonify({"ok": False}), 500

    return jsonify({"ok": True, "result": result})
