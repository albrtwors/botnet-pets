"""Telegram Stars checkout for the Golden and Celestial machines."""
from __future__ import annotations

import json
import secrets

import requests as http
from flask import current_app

from models import db
from services import bots as bots_service
from services import content as C
from services import economy
from utils.errors import ApiError
from utils.timeutil import now as now_ts

TELEGRAM_API = "https://api.telegram.org/bot{token}/{method}"


def _product_prices() -> dict[str, int]:
    cfg = current_app.config
    return {
        "golden_machine": int(cfg.get("STARS_GOLDEN_PRICE", 1000)),
        "celestial_machine": int(cfg.get("STARS_CELESTIAL_PRICE", 3000)),
    }


def _machine_for_product(product: str) -> str:
    if product == "golden_machine":
        return "golden"
    if product == "celestial_machine":
        return "celestial"
    raise ApiError("Producto Stars desconocido.", 400, "unknown_product")


def _telegram_call(method: str, payload: dict) -> dict:
    token = current_app.config.get("TELEGRAM_BOT_TOKEN") or ""
    if not token:
        raise ApiError("Telegram no está configurado.", 500, "server_misconfigured")
    try:
        response = http.post(
            TELEGRAM_API.format(token=token, method=method), json=payload, timeout=15
        )
        data = response.json()
    except (http.RequestException, ValueError) as exc:
        raise ApiError(
            "No se pudo contactar con Telegram. Intenta de nuevo.",
            502,
            "telegram_unavailable",
        ) from exc
    if not data.get("ok"):
        raise ApiError(
            data.get("description") or "Telegram rechazó la operación.",
            502,
            "telegram_error",
        )
    return data


def create_invoice(user_id: int, product: str, timestamp: int | None = None) -> dict:
    ts = int(timestamp or now_ts())
    prices = _product_prices()
    if product not in prices:
        raise ApiError("Producto Stars desconocido.", 400, "unknown_product")
    machine = _machine_for_product(product)
    stars = prices[product]
    payload = f"bp_{user_id}_{product}_{secrets.token_urlsafe(12)}"
    payment_id = db.insert(
        "INSERT INTO star_payments(user_id, invoice_payload, product, stars, status, created_at) "
        "VALUES (?, ?, ?, ?, 'pending', ?)",
        (user_id, payload, product, stars, ts),
    )
    label = C.MACHINES[machine]["label"]

    if current_app.config.get("STARS_SIMULATION_MODE"):
        return {
            "payment_id": payment_id,
            "product": product,
            "machine": machine,
            "stars": stars,
            "payload": payload,
            "simulation": True,
            "invoice_link": None,
        }

    data = _telegram_call(
        "createInvoiceLink",
        {
            "title": label,
            "description": C.MACHINES[machine]["description"],
            "payload": payload,
            "currency": "XTR",
            "prices": [{"label": label, "amount": stars}],
        },
    )
    return {
        "payment_id": payment_id,
        "product": product,
        "machine": machine,
        "stars": stars,
        "payload": payload,
        "simulation": False,
        "invoice_link": data.get("result"),
    }


def _grant_paid(payment: dict, charge_id: str | None, ts: int) -> dict:
    if payment["status"] == "paid":
        stored = payment.get("result_json")
        return json.loads(stored) if stored else {"already_paid": True}
    cursor = db.execute(
        "UPDATE star_payments SET status='paid', paid_at=?, "
        "telegram_payment_charge_id=COALESCE(?, telegram_payment_charge_id) "
        "WHERE id=? AND status='pending'",
        (ts, charge_id, payment["id"]),
    )
    if getattr(cursor, "rowcount", 1) == 0:
        fresh = db.query_one("SELECT * FROM star_payments WHERE id=?", (payment["id"],))
        if fresh and fresh["status"] == "paid" and fresh.get("result_json"):
            return json.loads(fresh["result_json"])
    machine = _machine_for_product(payment["product"])
    bot = bots_service.grant_bot(int(payment["user_id"]), machine, ts)
    try:
        from services.notification_schedule import refresh_user_alert

        refresh_user_alert(int(payment["user_id"]), ts)
    except Exception:
        pass
    result = {
        "payment_id": payment["id"],
        "product": payment["product"],
        "bot": {
            "id": bot["id"],
            "name": bot["name"],
            "rank": bot["rank"],
            "species": bot["species"],
            "status": bot["status"],
        },
    }
    db.execute(
        "UPDATE star_payments SET result_json=? WHERE id=?",
        (json.dumps(result, ensure_ascii=False), payment["id"]),
    )
    return result


def simulate_payment(user_id: int, payment_id: int, timestamp: int | None = None) -> dict:
    if not current_app.config.get("STARS_SIMULATION_MODE"):
        raise ApiError("Pagos simulados deshabilitados.", 403, "simulation_disabled")
    ts = int(timestamp or now_ts())
    with economy.user_lock(user_id):
        payment = db.query_one(
            "SELECT * FROM star_payments WHERE id=? AND user_id=?", (payment_id, user_id)
        )
        if not payment:
            raise ApiError("Pago no encontrado.", 404, "payment_not_found")
        if payment["status"] == "paid":
            return {
                "payment_id": payment["id"],
                "status": "paid",
                "result": json.loads(payment.get("result_json") or "{}"),
            }
        if payment["status"] != "pending":
            raise ApiError("Este pago ya no está pendiente.", 409, "payment_not_pending")
        result = _grant_paid(payment, f"sim_{payment_id}_{ts}", ts)
        return {"payment_id": payment["id"], "status": "paid", "result": result}


def handle_successful_payment(update: dict, timestamp: int | None = None) -> dict | None:
    ts = int(timestamp or now_ts())
    message = update.get("message") or update.get("edited_message") or {}
    payment = message.get("successful_payment")
    if not payment:
        return None
    payload = payment.get("invoice_payload", "")
    row = db.query_one("SELECT * FROM star_payments WHERE invoice_payload=?", (payload,))
    if not row:
        return {"ignored": True, "reason": "unknown_payload"}
    expected = int(row["stars"])
    if int(payment.get("total_amount", 0)) != expected:
        db.execute("UPDATE star_payments SET status='failed' WHERE id=?", (row["id"],))
        return {"ignored": True, "reason": "amount_mismatch"}
    with economy.user_lock(int(row["user_id"])):
        fresh = db.query_one("SELECT * FROM star_payments WHERE id=?", (row["id"],))
        _grant_paid(fresh, payment.get("telegram_payment_charge_id"), ts)
    return {"payment_id": row["id"], "status": "paid"}


def answer_pre_checkout(query_id: str, ok: bool = True, error: str | None = None) -> None:
    payload: dict = {"pre_checkout_query_id": query_id, "ok": ok}
    if error:
        payload["error_message"] = error
    _telegram_call("answerPreCheckoutQuery", payload)


def payments_for_user(user_id: int) -> list[dict]:
    return db.query(
        "SELECT id, product, stars, status, created_at, paid_at FROM star_payments "
        "WHERE user_id=? ORDER BY id DESC LIMIT 20",
        (user_id,),
    )
