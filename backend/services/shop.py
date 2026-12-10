"""Shop: care items, slots, XP boosts and machine crafting."""
from __future__ import annotations

import json

from models import db
from services import bots as bots_service
from services import content as C
from services import economy
from utils.errors import ApiError
from utils.timeutil import now as now_ts


def _deduct(user_id: int, price: int, kind: str, meta: dict, ts: int) -> int:
    user = db.query_one("SELECT balance FROM users WHERE id=?", (user_id,))
    if not user or int(user["balance"] or 0) < price:
        raise ApiError("No tienes suficientes Botcoins.", 409, "insufficient_balance")
    balance = int(user["balance"]) - price
    cursor = db.execute(
        "UPDATE users SET balance=balance-?, updated_at=? WHERE id=? AND balance>=?",
        (price, ts, user_id, price),
    )
    if getattr(cursor, "rowcount", 1) == 0:
        raise ApiError("No tienes suficientes Botcoins.", 409, "insufficient_balance")
    db.execute(
        "INSERT INTO ledger(user_id, kind, amount, balance_after, meta_json, created_at) "
        "VALUES (?, ?, ?, ?, ?, ?)",
        (user_id, kind, -price, balance, json.dumps(meta, ensure_ascii=False), ts),
    )
    return balance


def buy_care_item(user_id: int, item_key: str, timestamp: int | None = None) -> dict:
    ts = int(timestamp or now_ts())
    item = C.CARE_ITEMS.get(item_key)
    if not item:
        raise ApiError("Ítem desconocido.", 404, "unknown_item")
    with economy.user_lock(user_id):
        economy.sync_user(user_id, ts)
        price = int(item["price"])
        balance = _deduct(user_id, price, "shop_care", {"item": item_key}, ts)
        db.execute(
            "INSERT INTO inventory(user_id, item_key, quantity, updated_at) VALUES (?, ?, 1, ?) "
            "ON CONFLICT(user_id, item_key) DO UPDATE SET quantity=quantity+1, "
            "updated_at=excluded.updated_at",
            (user_id, item_key, ts),
        )
        qty = int(
            db.scalar(
                "SELECT quantity FROM inventory WHERE user_id=? AND item_key=?",
                (user_id, item_key),
            )
            or 0
        )
        return {
            "item_key": item_key,
            "quantity": qty,
            "balance": balance,
            "price": price,
        }


def buy_boost(user_id: int, boost_key: str, timestamp: int | None = None) -> dict:
    ts = int(timestamp or now_ts())
    boost = C.BOOSTS.get(boost_key)
    if not boost:
        raise ApiError("Boost desconocido.", 404, "unknown_boost")
    with economy.user_lock(user_id):
        economy.sync_user(user_id, ts)
        price = int(boost["price"])
        balance = _deduct(user_id, price, "shop_boost", {"boost": boost_key}, ts)
        existing = db.query_one(
            "SELECT * FROM xp_boosts WHERE user_id=? AND boost_key=? AND expires_at>? "
            "ORDER BY expires_at DESC LIMIT 1",
            (user_id, boost_key, ts),
        )
        if existing:
            new_expiry = int(existing["expires_at"]) + int(boost["duration"])
            db.execute(
                "UPDATE xp_boosts SET expires_at=? WHERE id=?",
                (new_expiry, existing["id"]),
            )
            boost_id = existing["id"]
        else:
            new_expiry = ts + int(boost["duration"])
            boost_id = db.insert(
                "INSERT INTO xp_boosts(user_id, boost_key, multiplier, expires_at, created_at) "
                "VALUES (?, ?, ?, ?, ?)",
                (user_id, boost_key, float(boost["multiplier"]), new_expiry, ts),
            )
        return {
            "boost_id": boost_id,
            "boost_key": boost_key,
            "multiplier": float(boost["multiplier"]),
            "expires_at": new_expiry,
            "remaining_seconds": max(0, new_expiry - ts),
            "balance": balance,
            "price": price,
        }


def buy_slot(user_id: int, timestamp: int | None = None) -> dict:
    ts = int(timestamp or now_ts())
    with economy.user_lock(user_id):
        economy.sync_user(user_id, ts)
        user = db.query_one("SELECT slots FROM users WHERE id=?", (user_id,))
        current = int(user["slots"] or 1)
        if current >= C.MAX_SLOTS:
            raise ApiError(f"Ya tienes el máximo de {C.MAX_SLOTS} slots.", 409, "max_slots")
        price = C.SLOT_PRICES.get(current + 1)
        if price is None:
            raise ApiError("No hay más slots disponibles.", 409, "max_slots")
        balance = _deduct(user_id, int(price), "shop_slot", {"slot": current + 1}, ts)
        new_index = current + 1
        db.execute(
            "INSERT OR IGNORE INTO user_slots(user_id, slot_index, source, acquired_at) "
            "VALUES (?, ?, 'purchase', ?)",
            (user_id, new_index, ts),
        )
        db.execute(
            "UPDATE users SET slots=?, updated_at=? WHERE id=?",
            (new_index, ts, user_id),
        )
        return {
            "slots": new_index,
            "slot_index": new_index,
            "balance": balance,
            "price": int(price),
            "next_price": C.SLOT_PRICES.get(new_index + 1) if new_index < C.MAX_SLOTS else None,
        }


def craft_normal_machine(user_id: int, timestamp: int | None = None) -> dict:
    ts = int(timestamp or now_ts())
    with economy.user_lock(user_id):
        economy.sync_user(user_id, ts)
        pieces = int(
            db.scalar(
                "SELECT quantity FROM inventory WHERE user_id=? AND item_key=?",
                (user_id, C.MACHINE_PIECE_KEY),
            )
            or 0
        )
        required = int(C.MACHINES["normal"]["pieces_required"] or 3)
        if pieces < required:
            raise ApiError(
                f"Necesitas {required} piezas de máquina normal (tienes {pieces}).",
                409,
                "not_enough_pieces",
            )
        cursor = db.execute(
            "UPDATE inventory SET quantity=quantity-?, updated_at=? "
            "WHERE user_id=? AND item_key=? AND quantity>=?",
            (required, ts, user_id, C.MACHINE_PIECE_KEY, required),
        )
        if getattr(cursor, "rowcount", 1) == 0:
            raise ApiError("No tienes suficientes piezas.", 409, "not_enough_pieces")
        bot = bots_service.grant_bot(user_id, "normal", ts)
        return {
            "bot": {
                "id": bot["id"],
                "name": bot["name"],
                "rank": bot["rank"],
                "species": bot["species"],
                "status": bot["status"],
            },
            "pieces_left": pieces - required,
        }


def catalog() -> dict:
    return {
        "care_items": C.CARE_ITEMS,
        "boosts": C.BOOSTS,
        "slots": {
            "max": C.MAX_SLOTS,
            "prices": C.SLOT_PRICES,
        },
        "machines": C.MACHINES,
        "machine_piece_key": C.MACHINE_PIECE_KEY,
    }
