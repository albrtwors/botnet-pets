from __future__ import annotations

from flask import Blueprint, g, jsonify

from security.auth import require_auth
from security.rate_limit import rate_limit
from services import users as users_service

bp = Blueprint("me", __name__)


@bp.get("/me")
@require_auth
@rate_limit("me", 120, 60)
def me():
    return jsonify(users_service.build_me(g.user_id))
