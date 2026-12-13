from __future__ import annotations

from flask import Blueprint, g, jsonify

from routes.helpers import body
from security.auth import require_auth
from security.idempotency import idempotent
from security.rate_limit import rate_limit
from services import users as users_service
from services import withdrawals as withdrawals_service

bp = Blueprint("withdrawals", __name__)


@bp.get("/withdrawals")
@require_auth
@rate_limit("withdrawals", 60, 60)
def list_mine():
    return jsonify({"withdrawals": withdrawals_service.list_withdrawals(g.user_id)})


@bp.post("/withdrawals")
@require_auth
@rate_limit("withdraw-request", 5, 3600)
@idempotent
def request_withdrawal():
    data = body()
    amount = data.get("amount")
    try:
        amount = int(amount) if amount is not None else None
    except (TypeError, ValueError):
        from utils.errors import ApiError

        raise ApiError("Monto inválido.", 400, "invalid_amount")
    result = withdrawals_service.request_withdrawal(
        g.user_id,
        amount=amount,
        wallet_address=data.get("wallet_address"),
    )
    return {**result, "me": users_service.build_me(g.user_id)}


@bp.post("/profile/wallet")
@require_auth
@rate_limit("wallet", 20, 3600)
@idempotent
def set_wallet():
    data = body()
    result = users_service.set_wallet(g.user_id, str(data.get("address", "")))
    return {**result, "me": users_service.build_me(g.user_id)}


@bp.delete("/profile/wallet")
@require_auth
@rate_limit("wallet-unlink", 20, 3600)
def unlink_wallet():
    result = users_service.unlink_wallet(g.user_id)
    return {**result, "me": users_service.build_me(g.user_id)}
