from __future__ import annotations

from flask import Blueprint, g, jsonify

from security.auth import require_auth
from security.idempotency import idempotent
from security.rate_limit import rate_limit
from services import rewards as rewards_service
from services import users as users_service

bp = Blueprint("rewards", __name__)


@bp.get("/rewards")
@require_auth
@rate_limit("rewards", 60, 60)
def rewards_state():
    me = users_service.build_me(g.user_id)
    return jsonify({"daily": me["daily"], "me": me})


@bp.post("/rewards/daily/claim")
@require_auth
@rate_limit("daily-claim", 10, 3600)
@idempotent
def claim_daily():
    daily = rewards_service.claim_daily(g.user_id)
    return {"daily": daily, "me": users_service.build_me(g.user_id)}
