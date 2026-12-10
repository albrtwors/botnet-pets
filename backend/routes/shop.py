from __future__ import annotations

from flask import Blueprint, g, jsonify

from security.auth import require_auth
from security.idempotency import idempotent
from security.rate_limit import rate_limit
from services import shop as shop_service
from services import users as users_service

bp = Blueprint("shop", __name__)


def _action(payload: dict) -> dict:
    return {**payload, "me": users_service.build_me(g.user_id)}


@bp.get("/shop")
@require_auth
@rate_limit("shop", 120, 60)
def catalog():
    return jsonify({"catalog": shop_service.catalog(), "me": users_service.build_me(g.user_id)})


@bp.post("/shop/care/<item_key>")
@require_auth
@rate_limit("buy-care", 40, 60)
@idempotent
def buy_care(item_key: str):
    return _action(shop_service.buy_care_item(g.user_id, item_key))


@bp.post("/shop/boost/<boost_key>")
@require_auth
@rate_limit("buy-boost", 20, 60)
@idempotent
def buy_boost(boost_key: str):
    return _action(shop_service.buy_boost(g.user_id, boost_key))


@bp.post("/shop/slot")
@require_auth
@rate_limit("buy-slot", 10, 60)
@idempotent
def buy_slot():
    return _action(shop_service.buy_slot(g.user_id))


@bp.post("/shop/craft-normal")
@require_auth
@rate_limit("craft", 10, 60)
@idempotent
def craft_normal():
    return _action(shop_service.craft_normal_machine(g.user_id))
