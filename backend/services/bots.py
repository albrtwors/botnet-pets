"""Robots: gacha, activation, 24h awakening, care and retirement helpers."""
from __future__ import annotations

import json
import random
import re
from typing import Any

from flask import current_app

from models import db
from services import content as C
from services import economy
from utils.errors import ApiError
from utils.timeutil import DAY, HOUR, now as now_ts

NAME_RE = re.compile(r"^[A-Za-z0-9ÁÉÍÓÚáéíóúÑñÜü _\-\.]{2,20}$")

NAME_PREFIXES = [
    "Chispa",
    "Tuerca",
    "Voltio",
    "Óxido",
    "Neón",
    "Servo",
    "Píxel",
    "Yunque",
    "Prisma",
    "Carbón",
    "Grillo",
    "Fusión",
]

DEFAULT_NAME_RE = re.compile(
    r"^(?:" + "|".join(re.escape(prefix) for prefix in NAME_PREFIXES) + r")-\d{2}$"
)


def sanitize_name(raw: str) -> str:
    """Trim control characters and collapse whitespace before validation."""
    clean = (raw or "").replace("\u200b", " ")
    clean = re.sub(r"[\x00-\x1f\x7f]", " ", clean)
    return re.sub(r"\s+", " ", clean).strip()


def is_default_name(name: str) -> bool:
    """True while the robot still carries the generated placeholder name."""
    return bool(DEFAULT_NAME_RE.match((name or "").strip()))


def has_activated_before(user_id: int, exclude_bot_id: int | None = None) -> bool:
    if exclude_bot_id is None:
        return bool(
            db.scalar(
                "SELECT 1 FROM bots WHERE user_id=? AND activated_at IS NOT NULL LIMIT 1",
                (user_id,),
            )
        )
    return bool(
        db.scalar(
            "SELECT 1 FROM bots WHERE user_id=? AND activated_at IS NOT NULL AND id != ? LIMIT 1",
            (user_id, exclude_bot_id),
        )
    )


def _pick_rank(machine: str) -> str:
    odds = C.MACHINES[machine]["odds"]
    ranks = list(odds.keys())
    weights = [odds[r] for r in ranks]
    return random.choices(ranks, weights=weights, k=1)[0]


def _random_name(species: dict) -> str:
    serial = random.randint(10, 99)
    return f"{random.choice(NAME_PREFIXES)}-{serial}"


def grant_bot(user_id: int, machine: str = "normal", timestamp: int | None = None) -> dict:
    """Roll a robot from a machine and place it in stasis (no slot needed yet)."""
    ts = int(timestamp or now_ts())
    if machine not in C.MACHINES:
        raise ApiError("Máquina desconocida.", 400, "unknown_machine")
    rank = _pick_rank(machine)
    species = random.choice(C.SPECIES)
    trait = random.choice(C.TRAITS[rank])
    name = _random_name(species)
    lifespan = int(C.RANKS[rank]["lifespan_days"])
    bot_id = db.insert(
        "INSERT INTO bots(user_id, species, name, rank, trait_key, trait_json, level, xp, "
        "oil, battery, maintenance, status, lifespan_days, created_at) "
        "VALUES (?, ?, ?, ?, ?, ?, 1, 0, 100, 100, 100, 'stasis', ?, ?)",
        (
            user_id,
            species["key"],
            name,
            rank,
            trait["key"],
            json.dumps(trait, ensure_ascii=False),
            lifespan,
            ts,
        ),
    )
    return db.query_one("SELECT * FROM bots WHERE id=?", (bot_id,)) or {}


def living_bot_count(user_id: int) -> int:
    return int(
        db.scalar(
            "SELECT COUNT(*) FROM bots WHERE user_id=? AND status IN ('stasis','awakening','active')",
            (user_id,),
        )
        or 0
    )


def free_roll_available(user_id: int) -> bool:
    """Emergency free pull only when the player has no living robot at all."""
    return living_bot_count(user_id) == 0


def active_slot_indexes(user_id: int) -> set[int]:
    rows = db.query(
        "SELECT slot_index FROM bots WHERE user_id=? AND status IN ('active','awakening') "
        "AND slot_index IS NOT NULL",
        (user_id,),
    )
    return {int(r["slot_index"]) for r in rows}


def activate_bot(user_id: int, bot_id: int, timestamp: int | None = None) -> dict:
    ts = int(timestamp or now_ts())
    economy.sync_user(user_id, ts)
    bot = db.query_one("SELECT * FROM bots WHERE id=? AND user_id=?", (bot_id, user_id))
    if not bot:
        raise ApiError("Robot no encontrado.", 404, "bot_not_found")
    if bot["status"] != "stasis":
        raise ApiError("Este robot ya está activo o retirado.", 409, "bot_not_stasis")

    user = db.query_one("SELECT * FROM users WHERE id=?", (user_id,))
    slots = int(user["slots"] if user else 1)
    used = active_slot_indexes(user_id)
    free = next((i for i in range(1, slots + 1) if i not in used), None)
    if free is None:
        raise ApiError(
            "Todos tus slots están ocupados. Compra otro slot en la tienda.",
            409,
            "no_free_slot",
        )

    # The very first robot a player activates starts mining immediately. The
    # 24h awakening only applies to later robots/cycles.
    if not has_activated_before(user_id, bot_id):
        dies_at = ts + int(bot["lifespan_days"] or C.RANKS[bot["rank"]]["lifespan_days"]) * DAY
        db.execute(
            "UPDATE bots SET status='active', slot_index=?, awaken_at=NULL, dies_at=?, "
            "activated_at=?, last_calculated_at=?, oil=100, battery=100, maintenance=100 "
            "WHERE id=? AND status='stasis'",
            (free, dies_at, ts, ts, bot_id),
        )
        _pay_referral_activation_bonus(user_id, ts)
        return db.query_one("SELECT * FROM bots WHERE id=?", (bot_id,)) or {}

    awaken_at = ts + C.AWAKEN_HOURS * HOUR
    db.execute(
        "UPDATE bots SET status='awakening', slot_index=?, awaken_at=?, activated_at=?, "
        "last_calculated_at=?, oil=100, battery=100, maintenance=100 WHERE id=? AND status='stasis'",
        (free, awaken_at, ts, ts, bot_id),
    )
    _pay_referral_activation_bonus(user_id, ts)

    return db.query_one("SELECT * FROM bots WHERE id=?", (bot_id,)) or {}


def _pay_referral_activation_bonus(user_id: int, ts: int) -> None:
    referral = db.query_one(
        "SELECT * FROM referrals WHERE invitee_id=? AND bonus_paid=0", (user_id,)
    )
    if not referral:
        return
    bonus = int(current_app.config.get("REFERRAL_SIGNUP_BONUS", 1000))
    inviter_id = int(referral["inviter_id"])
    inviter = db.query_one("SELECT balance FROM users WHERE id=?", (inviter_id,))
    if not inviter:
        return
    new_balance = int(inviter["balance"] or 0) + bonus
    db.execute(
        "UPDATE users SET balance=?, referral_earnings=referral_earnings+?, updated_at=? WHERE id=?",
        (new_balance, bonus, ts, inviter_id),
    )
    db.execute(
        "UPDATE referrals SET bonus_paid=? WHERE id=?", (bonus, referral["id"])
    )
    db.execute(
        "INSERT INTO ledger(user_id, kind, amount, balance_after, meta_json, created_at) "
        "VALUES (?, 'referral_bonus', ?, ?, ?, ?)",
        (
            inviter_id,
            bonus,
            new_balance,
            json.dumps({"invitee_id": user_id}),
            ts,
        ),
    )


def awakening_coin_cost(bot: dict, timestamp: int | None = None) -> int:
    ts = int(timestamp or now_ts())
    remaining = max(0, int(bot.get("awaken_at") or 0) - ts)
    if remaining <= 0:
        return 0
    hours = max(1, int((remaining + HOUR - 1) // HOUR))
    return hours * C.AWAKEN_COIN_COST_PER_HOUR


def speed_up_with_coins(user_id: int, bot_id: int, timestamp: int | None = None) -> dict:
    ts = int(timestamp or now_ts())
    economy.sync_user(user_id, ts)
    bot = db.query_one("SELECT * FROM bots WHERE id=? AND user_id=?", (bot_id, user_id))
    if not bot:
        raise ApiError("Robot no encontrado.", 404, "bot_not_found")
    if bot["status"] != "awakening":
        raise ApiError("Este robot no está despertando.", 409, "not_awakening")
    cost = awakening_coin_cost(bot, ts)
    if cost <= 0:
        raise ApiError("El robot ya está despierto.", 409, "already_awake")
    user = db.query_one("SELECT balance FROM users WHERE id=?", (user_id,))
    balance = int(user["balance"] or 0)
    if balance < cost:
        raise ApiError(
            f"Necesitas {cost:,} Botcoins para acelerar el despertar.".replace(",", "."),
            409,
            "insufficient_balance",
        )
    db.execute(
        "UPDATE users SET balance=balance-?, updated_at=? WHERE id=? AND balance>=?",
        (cost, ts, user_id, cost),
    )
    db.execute(
        "UPDATE bots SET awaken_at=?, last_calculated_at=? WHERE id=?",
        (ts, ts, bot_id),
    )
    db.execute(
        "INSERT INTO ledger(user_id, kind, amount, balance_after, meta_json, created_at) "
        "VALUES (?, 'awaken_speedup', ?, ?, ?, ?)",
        (user_id, -cost, balance - cost, json.dumps({"bot_id": bot_id}), ts),
    )
    try:
        from services.notification_schedule import refresh_user_alert

        refresh_user_alert(user_id, ts)
    except Exception:
        pass
    return db.query_one("SELECT * FROM bots WHERE id=?", (bot_id,)) or {}


def apply_awaken_ad(user_id: int, bot_id: int, timestamp: int | None = None) -> dict:
    ts = int(timestamp or now_ts())
    bot = db.query_one("SELECT * FROM bots WHERE id=? AND user_id=?", (bot_id, user_id))
    if not bot:
        raise ApiError("Robot no encontrado.", 404, "bot_not_found")
    if bot["status"] != "awakening":
        raise ApiError("Este robot no está despertando.", 409, "not_awakening")
    if int(bot["ads_speedup"] or 0) >= C.AWAKEN_MAX_ADS:
        raise ApiError(
            f"Máximo {C.AWAKEN_MAX_ADS} anuncios por despertar.", 409, "awaken_ad_limit"
        )
    remaining = int(bot["awaken_at"] or 0) - ts
    if remaining <= 0:
        raise ApiError("El robot ya está despierto.", 409, "already_awake")
    new_awaken = max(ts, int(bot["awaken_at"] or 0) - C.AWAKEN_AD_HOURS * HOUR)
    db.execute(
        "UPDATE bots SET awaken_at=?, ads_speedup=ads_speedup+1 WHERE id=?",
        (new_awaken, bot_id),
    )
    try:
        from services.notification_schedule import refresh_user_alert

        refresh_user_alert(user_id, ts)
    except Exception:
        pass
    return db.query_one("SELECT * FROM bots WHERE id=?", (bot_id,)) or {}


def speed_up_from_ad_result(user_id: int, bot_id: int, timestamp: int | None = None) -> dict:
    return apply_awaken_ad(user_id, bot_id, timestamp)


def use_care_item(user_id: int, bot_id: int, item_key: str, timestamp: int | None = None) -> dict:
    ts = int(timestamp or now_ts())
    economy.sync_user(user_id, ts)
    item = C.CARE_ITEMS.get(item_key)
    if not item:
        raise ApiError("Ítem de cuidado desconocido.", 400, "unknown_item")
    bot = db.query_one("SELECT * FROM bots WHERE id=? AND user_id=?", (bot_id, user_id))
    if not bot:
        raise ApiError("Robot no encontrado.", 404, "bot_not_found")
    if bot["status"] not in ("active", "awakening"):
        raise ApiError(
            "Solo puedes cuidar robots activos o despertando.", 409, "bot_not_careable"
        )
    stat = item["stat"]
    current = float(bot[stat])
    if current >= 99.999:
        raise ApiError("Ese cuidado ya está al 100%.", 409, "already_full")

    inv = db.query_one(
        "SELECT quantity FROM inventory WHERE user_id=? AND item_key=?", (user_id, item_key)
    )
    if not inv or int(inv["quantity"]) <= 0:
        raise ApiError("No tienes ese ítem en el inventario.", 409, "item_not_owned")

    db.execute(
        "UPDATE inventory SET quantity=quantity-1, updated_at=? "
        "WHERE user_id=? AND item_key=? AND quantity>0",
        (ts, user_id, item_key),
    )
    new_value = min(100.0, current + float(item["restore"]))
    xp, level, gained = economy.apply_xp(
        float(bot["xp"]), int(bot["level"]), C.CARE_XP[stat]
    )
    db.execute(
        f"UPDATE bots SET {stat}=?, last_care_at=?, xp=?, level=? WHERE id=?",
        (new_value, ts, xp, level, bot_id),
    )
    user_xp = int(db.scalar("SELECT xp FROM users WHERE id=?", (user_id,)) or 0) + 6
    user_level, _, _ = economy.user_level_for_xp(user_xp)
    db.execute(
        "UPDATE users SET xp=?, level=?, updated_at=? WHERE id=?",
        (user_xp, user_level, ts, user_id),
    )
    updated = db.query_one("SELECT * FROM bots WHERE id=?", (bot_id,)) or {}
    updated["_care_xp"] = C.CARE_XP[stat]
    updated["_levels_gained"] = gained
    return updated


def rename_bot(user_id: int, bot_id: int, name: str, timestamp: int | None = None) -> dict:
    clean = sanitize_name(name)
    if not NAME_RE.match(clean):
        raise ApiError(
            "Nombre inválido: 2-20 caracteres alfanuméricos, espacios, guiones o puntos.",
            400,
            "invalid_name",
        )
    bot = db.query_one("SELECT id FROM bots WHERE id=? AND user_id=?", (bot_id, user_id))
    if not bot:
        raise ApiError("Robot no encontrado.", 404, "bot_not_found")
    db.execute(
        "UPDATE bots SET name=? WHERE id=?",
        (clean, bot_id),
    )
    return db.query_one("SELECT * FROM bots WHERE id=?", (bot_id,)) or {}


def free_roll(user_id: int, timestamp: int | None = None) -> dict:
    economy.sync_user(user_id, int(timestamp or now_ts()))
    if not free_roll_available(user_id):
        raise ApiError(
            "Todavía tienes robots vivos. La tirada de emergencia solo se activa si no queda ninguno.",
            409,
            "free_roll_unavailable",
        )
    bot = grant_bot(user_id, "normal", timestamp)
    return bot
