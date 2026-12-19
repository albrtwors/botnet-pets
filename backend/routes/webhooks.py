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

    # Optional: handle /start and /avisos toggles if bot webhook is enabled.
    message = update.get("message") or update.get("edited_message") or {}
    text = str((message.get("text") or "")).strip()
    if text:
        try:
            from services.telegram_notifier import send_dm, set_opt_out

            chat = message.get("chat") or {}
            tg_id = chat.get("id") or (message.get("from") or {}).get("id")
            cmd = text.split()[0].lower()
            if cmd in {"/avisos", "/notificaciones", "/notifications"}:
                # Toggle: if currently opted out -> enable, else disable.
                from models import db

                row = db.query_one("SELECT notify_opt_out FROM users WHERE telegram_id=?", (str(tg_id),))
                if row:
                    currently_out = bool(row.get("notify_opt_out"))
                    set_opt_out(tg_id, not currently_out)
                    if currently_out:
                        send_dm(tg_id, "🔔 Notificaciones activadas. Te avisaré cuando tus robots necesiten cuidado o haya novedades.")
                    else:
                        send_dm(tg_id, "🔕 Notificaciones desactivadas. Puedes reactivarlas con /avisos.")
                else:
                    send_dm(tg_id, "Abre Botnet Pets primero para vincular tu cuenta, luego usa /avisos.")
                return jsonify({"ok": True, "handled": "avisos"})
            if cmd in {"/stop"}:
                set_opt_out(tg_id, True)
                send_dm(tg_id, "🔕 Notificaciones desactivadas. Puedes reactivarlas con /avisos.")
                return jsonify({"ok": True, "handled": "stop"})
            if cmd.startswith("/start"):
                # Don't spam; only answer start if it's a plain /start (no payload) or payload present.
                send_dm(tg_id, "🤖 Botnet Pets listo. Abre la mini app para cuidar tus robots y mantener la producción.")
                return jsonify({"ok": True, "handled": "start"})
        except Exception:
            current_app.logger.exception("telegram command handling failed")

    try:
        result = stars_service.handle_successful_payment(update, now())
    except Exception:  # pragma: no cover - Telegram will retry
        current_app.logger.exception("successful_payment processing failed")
        return jsonify({"ok": False}), 500

    return jsonify({"ok": True, "result": result})
