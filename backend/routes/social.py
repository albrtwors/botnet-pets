from __future__ import annotations

from flask import Blueprint, g, jsonify

from security.auth import require_auth
from security.rate_limit import rate_limit
from services import social as social_service

bp = Blueprint("social", __name__)


@bp.get("/social")
@require_auth
@rate_limit("social", 60, 60)
def social():
    return jsonify(social_service.social(g.user_id))


@bp.get("/leaderboards")
@require_auth
@rate_limit("leaderboards", 60, 60)
def leaderboards():
    return jsonify(social_service.leaderboard())
