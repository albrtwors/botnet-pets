from __future__ import annotations

from flask import Blueprint, g, jsonify

from routes.helpers import body, client_ip
from security.auth import require_auth
from security.rate_limit import rate_limit
from services import ads as ads_service
from services import users as users_service

bp = Blueprint("ads", __name__)


@bp.post("/ads/start")
@require_auth
@rate_limit("ads-start", 30, 60)
def start_ad():
    data = body()
    session = ads_service.start_session(
        g.user_id,
        str(data.get("purpose", "")),
        str(data.get("target", "")),
        ip=client_ip(),
    )
    return jsonify({"session": session})


@bp.post("/ads/complete")
@require_auth
@rate_limit("ads-complete", 30, 60)
def complete_ad():
    token = str(body().get("session_token", ""))
    result = ads_service.complete_session(g.user_id, token)
    return jsonify({"completion": result, "me": users_service.build_me(g.user_id)})
