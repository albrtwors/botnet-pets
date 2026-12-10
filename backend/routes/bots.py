from __future__ import annotations

from flask import Blueprint, g, jsonify

from routes.helpers import body
from security.auth import require_auth
from security.idempotency import idempotent
from security.rate_limit import rate_limit
from services import bots as bots_service
from services import users as users_service

bp = Blueprint("bots", __name__)


def _action(payload: dict) -> dict:
    return {**payload, "me": users_service.build_me(g.user_id)}


@bp.get("/bots")
@require_auth
@rate_limit("bots-list", 120, 60)
def list_bots():
    return jsonify(users_service.build_me(g.user_id))


@bp.post("/bots/free-roll")
@require_auth
@rate_limit("free-roll", 6, 3600)
@idempotent
def free_roll():
    bot = bots_service.free_roll(g.user_id)
    return _action(
        {
            "bot": {
                "id": bot["id"],
                "name": bot["name"],
                "rank": bot["rank"],
                "species": bot["species"],
                "status": bot["status"],
            }
        }
    )


@bp.post("/bots/<int:bot_id>/activate")
@require_auth
@rate_limit("activate", 30, 60)
@idempotent
def activate(bot_id: int):
    bot = bots_service.activate_bot(g.user_id, bot_id)
    return _action(
        {
            "bot": {
                "id": bot["id"],
                "status": bot["status"],
                "awaken_at": bot["awaken_at"],
                "slot_index": bot["slot_index"],
            }
        }
    )


@bp.post("/bots/<int:bot_id>/use-item")
@require_auth
@rate_limit("use-item", 60, 60)
@idempotent
def use_item(bot_id: int):
    item_key = str(body().get("item_key", ""))
    bot = bots_service.use_care_item(g.user_id, bot_id, item_key)
    return _action(
        {
            "bot_id": bot_id,
            "item_key": item_key,
            "stats": {
                "oil": bot.get("oil"),
                "battery": bot.get("battery"),
                "maintenance": bot.get("maintenance"),
            },
            "care_xp": bot.get("_care_xp"),
            "levels_gained": bot.get("_levels_gained", 0),
        }
    )


@bp.post("/bots/<int:bot_id>/rename")
@require_auth
@rate_limit("rename", 20, 3600)
@idempotent
def rename(bot_id: int):
    name = str(body().get("name", ""))
    bot = bots_service.rename_bot(g.user_id, bot_id, name)
    return _action({"bot": {"id": bot["id"], "name": bot["name"]}})


@bp.post("/bots/<int:bot_id>/awaken/speedup")
@require_auth
@rate_limit("awaken-speedup", 20, 60)
@idempotent
def awaken_speedup(bot_id: int):
    bot = bots_service.speed_up_with_coins(g.user_id, bot_id)
    return _action(
        {
            "bot_id": bot_id,
            "awaken_at": bot["awaken_at"],
        }
    )
