"""Daily rewards and ad-doubling."""
from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone

from flask import current_app

from models import db
from services import content as C
from services import economy
from utils.errors import ApiError
from utils.timeutil import now as now_ts, utc_date

YESTERDAY_FMT = "%Y-%m-%d"


def _yesterday(today: str) -> str:
    dt = datetime.strptime(today, YESTERDAY_FMT).replace(tzinfo=timezone.utc)
    return (dt - timedelta(days=1)).strftime(YESTERDAY_FMT)


def daily_state(user: dict, timestamp: int | None = None) -> dict:
    ts = int(timestamp or now_ts())
    today = utc_date(ts)
    yesterday = _yesterday(today)
    last = user.get("last_claim_date")
    streak = int(user.get("streak_day") or 0)
    claimed_today = last == today

    if claimed_today:
        next_day = None
    elif last == yesterday:
        next_day = (streak % 7) + 1
    else:
        next_day = 1

    claim = db.query_one(
        "SELECT * FROM daily_claims WHERE user_id=? AND claim_date=?",
        (user["id"], today),
    )

    if claimed_today:
        completed = streak
    elif last == yesterday:
        completed = streak
    else:
        completed = 0

    claimed_days = [day for day in range(1, completed + 1)]
    double_ads_done = int(claim["double_ads_done"]) if claim else 0
    doubled = bool(claim["doubled"]) if claim else False

    return {
        "today": today,
        "can_claim": not claimed_today,
        "claimed_today": claimed_today,
        "next_day": next_day,
        "cycle_day": next_day if next_day else streak,
        "completed_days": claimed_days,
        "streak": streak,
        "claim": {
            "id": claim["id"] if claim else None,
            "day": claim["streak_day"] if claim else None,
            "reward": json.loads(claim["rewards_json"]) if claim else None,
            "doubled": doubled,
            "double_ads_done": double_ads_done,
            "double_ads_required": 3,
            "double_available": bool(claim) and not doubled and double_ads_done < 3,
        }
        if claim
        else None,
        "double_ads_required": 3,
    }


def _grant_items(user_id: int, items: dict[str, int], ts: int) -> None:
    for key, qty in items.items():
        if qty <= 0:
            continue
        db.execute(
            "INSERT INTO inventory(user_id, item_key, quantity, updated_at) VALUES (?, ?, ?, ?) "
            "ON CONFLICT(user_id, item_key) DO UPDATE SET quantity=quantity+excluded.quantity, "
            "updated_at=excluded.updated_at",
            (user_id, key, qty, ts),
        )


def _grant_reward(user_id: int, reward: dict, ts: int) -> int:
    """Apply coins + items + pieces. Returns coins granted."""
    coins = int(reward.get("coins", 0))
    if coins:
        db.execute(
            "UPDATE users SET balance=balance+?, updated_at=? WHERE id=?",
            (coins, ts, user_id),
        )
    _grant_items(user_id, reward.get("items", {}), ts)
    pieces = int(reward.get("pieces", 0))
    if pieces:
        _grant_items(user_id, {C.MACHINE_PIECE_KEY: pieces}, ts)
    return coins


def claim_daily(user_id: int, timestamp: int | None = None) -> dict:
    ts = int(timestamp or now_ts())
    with economy.user_lock(user_id):
        economy.sync_user(user_id, ts)
        user = db.query_one("SELECT * FROM users WHERE id=?", (user_id,))
        if not user:
            raise ApiError("Usuario no encontrado.", 404)
        state = daily_state(user, ts)
        if not state["can_claim"]:
            raise ApiError("Ya reclamaste la recompensa de hoy.", 409, "daily_already_claimed")

        last = user.get("last_claim_date")
        today = utc_date(ts)
        yesterday = _yesterday(today)
        if last == yesterday:
            day = (int(user["streak_day"]) % 7) + 1
        else:
            day = 1
        reward = C.DAILY_REWARDS[day - 1]

        claim_id = db.insert(
            "INSERT INTO daily_claims(user_id, claim_date, streak_day, rewards_json, created_at) "
            "VALUES (?, ?, ?, ?, ?)",
            (user_id, today, day, json.dumps(reward, ensure_ascii=False), ts),
        )
        coins = _grant_reward(user_id, reward, ts)
        new_balance = int(user["balance"] or 0) + coins
        db.execute(
            "UPDATE users SET streak_day=?, last_claim_date=?, updated_at=? WHERE id=?",
            (day, today, ts, user_id),
        )
        db.execute(
            "INSERT INTO ledger(user_id, kind, amount, balance_after, meta_json, created_at) "
            "VALUES (?, 'daily_reward', ?, ?, ?, ?)",
            (user_id, coins, new_balance, json.dumps({"day": day}), ts),
        )
        user = db.query_one("SELECT * FROM users WHERE id=?", (user_id,))
        result = daily_state(user, ts)
        result["claimed"] = {
            "id": claim_id,
            "day": day,
            "reward": reward,
            "coins": coins,
        }
        return result


def grant_double(user_id: int, claim_date: str, timestamp: int | None = None) -> dict | None:
    """Duplicate today's claimed reward. Called when the 3rd ad completes."""
    ts = int(timestamp or now_ts())
    with economy.user_lock(user_id):
        claim = db.query_one(
            "SELECT * FROM daily_claims WHERE user_id=? AND claim_date=?",
            (user_id, claim_date),
        )
        if not claim or int(claim["doubled"]):
            return None
        reward = json.loads(claim["rewards_json"])
        coins = _grant_reward(user_id, reward, ts)
        db.execute(
            "UPDATE daily_claims SET doubled=1 WHERE id=?", (claim["id"],)
        )
        user = db.query_one("SELECT balance FROM users WHERE id=?", (user_id,))
        balance = int(user["balance"] or 0)
        db.execute(
            "INSERT INTO ledger(user_id, kind, amount, balance_after, meta_json, created_at) "
            "VALUES (?, 'daily_double', ?, ?, ?, ?)",
            (user_id, coins, balance, json.dumps({"day": claim["streak_day"]}), ts),
        )
        return {"coins": coins, "reward": reward}


def increment_double_progress(user_id: int, claim_date: str) -> dict:
    ts = now_ts()
    claim = db.query_one(
        "SELECT * FROM daily_claims WHERE user_id=? AND claim_date=?",
        (user_id, claim_date),
    )
    if not claim:
        raise ApiError("No hay recompensa que duplicar hoy.", 409, "no_daily_claim")
    if int(claim["doubled"]):
        return {"doubled": True, "double_ads_done": 3, "granted": None}
    if int(claim["double_ads_done"]) >= 3:
        return {"doubled": False, "double_ads_done": 3, "granted": None}
    done = int(claim["double_ads_done"]) + 1
    db.execute(
        "UPDATE daily_claims SET double_ads_done=? WHERE id=?", (done, claim["id"])
    )
    granted = None
    if done >= 3:
        granted = grant_double(user_id, claim_date, ts)
    return {
        "doubled": done >= 3,
        "double_ads_done": done,
        "double_ads_required": 3,
        "granted": granted,
    }
