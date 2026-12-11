from __future__ import annotations

from flask import Blueprint, g, jsonify, request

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


@bp.get("/ads/sessions/<token>")
@require_auth
@rate_limit("ads-status", 120, 60)
def session_status(token: str):
    return jsonify({"session": ads_service.session_status(g.user_id, token)})


@bp.get("/ads/postback")
@rate_limit("ads-postback", 3000, 60)
def postback():
    """Server-to-server ad confirmation (Adsgram/Monetag reward URL).

    Configure the network's Reward URL as
    ``https://<api>/api/ads/postback?secret=<ADS_POSTBACK_SECRET>&userid=[userId]``
    (Adsgram replaces ``[userId]`` with the Telegram id).
    """
    result = ads_service.complete_from_postback(
        telegram_id=str(request.args.get("userid") or request.args.get("userId") or ""),
        secret=str(request.args.get("secret") or ""),
        reward_id=str(
            request.args.get("rewardid")
            or request.args.get("rewardId")
            or request.args.get("reward_id")
            or ""
        ),
    )
    return jsonify({"ok": True, **result})
