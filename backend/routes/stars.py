from __future__ import annotations

from flask import Blueprint, g, jsonify

from routes.helpers import body
from security.auth import require_auth
from security.idempotency import idempotent
from security.rate_limit import rate_limit
from services import stars as stars_service
from services import users as users_service

bp = Blueprint("stars", __name__)


@bp.post("/stars/invoice")
@require_auth
@rate_limit("stars-invoice", 10, 3600)
@idempotent
def invoice():
    product = str(body().get("product", ""))
    return jsonify(stars_service.create_invoice(g.user_id, product))


@bp.post("/stars/dev/pay")
@require_auth
@rate_limit("stars-dev-pay", 20, 3600)
@idempotent
def dev_pay():
    data = body()
    try:
        payment_id = int(data.get("payment_id"))
    except (TypeError, ValueError):
        from utils.errors import ApiError

        raise ApiError("payment_id inválido.", 400, "invalid_payment_id")
    result = stars_service.simulate_payment(g.user_id, payment_id)
    return {**result, "me": users_service.build_me(g.user_id)}


@bp.get("/stars/payments")
@require_auth
@rate_limit("stars-payments", 60, 60)
def payments():
    return jsonify({"payments": stars_service.payments_for_user(g.user_id)})
