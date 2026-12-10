from __future__ import annotations

from flask import Blueprint, jsonify, request

from routes.helpers import body
from security.auth import require_admin
from services import withdrawals as withdrawals_service

bp = Blueprint("admin", __name__)


@bp.get("/admin/withdrawals")
@require_admin
def list_withdrawals():
    status = request.args.get("status")
    return jsonify({"withdrawals": withdrawals_service.admin_list(status)})


@bp.post("/admin/withdrawals/<int:withdrawal_id>/review")
@require_admin
def review(withdrawal_id: int):
    data = body()
    result = withdrawals_service.review_withdrawal(
        withdrawal_id,
        str(data.get("action", "")),
        tx_hash=data.get("tx_hash"),
        note=data.get("note"),
        admin=str(data.get("admin", "admin")),
    )
    return jsonify(result)
