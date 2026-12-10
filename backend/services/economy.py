"""Lazy, server-authoritative economy engine.

Every read/action calls sync_user(): elapsed time since `last_calculated_at`
is integrated step by step (stats decay, production falls with them, XP grows,
robots retire). The client only receives a snapshot plus rates to interpolate
visually; it can never decide how many Botcoins were earned.
"""
from __future__ import annotations

import math
import threading
from contextlib import contextmanager
from typing import Any

from models import db
from services import content as C
from utils.timeutil import DAY, HOUR, monday_of, now as now_ts

_user_locks: dict[int, threading.RLock] = {}
_locks_guard = threading.Lock()


@contextmanager
def user_lock(user_id: int):
    with _locks_guard:
        lock = _user_locks.setdefault(int(user_id), threading.RLock())
    with lock:
        yield


# ---------------------------------------------------------------------------
# Pure math helpers
# ---------------------------------------------------------------------------
def stat_factor(value: float) -> float:
    """Severe, non-linear production factor for a single vital.

    < 20  -> 0 (hard cutoff)
    >= 90 -> 1 (optimal)
    in between -> cubic ramp, so a single neglected stat can cut output by
    ~70-95%. If any of the three vital stats is critical, the product is 0.
    """
    if value < C.CRITICAL_THRESHOLD:
        return 0.0
    if value >= C.OPTIMAL_THRESHOLD:
        return 1.0
    normalized = (value - C.CRITICAL_THRESHOLD) / (
        C.OPTIMAL_THRESHOLD - C.CRITICAL_THRESHOLD
    )
    return normalized**3


def care_multiplier(stats: dict[str, float]) -> float:
    if any(float(stats[s]) < C.CRITICAL_THRESHOLD for s in C.STATS):
        return 0.0
    factor = 1.0
    for stat in C.STATS:
        factor *= stat_factor(float(stats[stat]))
    if all(float(stats[s]) >= 99.99 for s in C.STATS):
        factor *= C.PRISTINE_BONUS
    return factor


def level_multiplier(level: int) -> float:
    return 1.0 + 0.03 * max(0, min(int(level), C.MAX_BOT_LEVEL) - 1)


def xp_needed_for_level(level: int) -> int:
    return int(C.BOT_LEVEL_XP_BASE * (max(1, level) ** C.BOT_LEVEL_XP_EXP))


def user_xp_needed(level: int) -> int:
    return int(C.USER_LEVEL_XP_BASE * (max(1, level) ** C.USER_LEVEL_XP_EXP))


def apply_xp(xp: float, level: int, gain: float) -> tuple[float, int, int]:
    """Returns (xp, level, levels_gained). XP is progress inside current level."""
    if level >= C.MAX_BOT_LEVEL:
        return 0.0, C.MAX_BOT_LEVEL, 0
    xp += max(0.0, gain)
    gained = 0
    while level < C.MAX_BOT_LEVEL and xp >= xp_needed_for_level(level):
        xp -= xp_needed_for_level(level)
        level += 1
        gained += 1
    if level >= C.MAX_BOT_LEVEL:
        xp = 0.0
    return xp, level, gained


def user_level_for_xp(xp: int) -> tuple[int, int, int]:
    """Return (level, xp_into_level, xp_needed)."""
    level = 1
    remaining = max(0, int(xp))
    while level < 99 and remaining >= user_xp_needed(level):
        remaining -= user_xp_needed(level)
        level += 1
    return level, remaining, user_xp_needed(level)


def decay_rates(bot: dict) -> dict[str, float]:
    rank = C.RANKS[bot["rank"]]
    trait = bot.get("trait") or {}
    drain = trait.get("drain") or {}
    return {
        stat: float(rank["decay"][stat]) * float(drain.get(stat, 1.0))
        for stat in C.STATS
    }


def _referral_bonus(referral_count: int) -> float:
    from flask import current_app

    per = float(current_app.config.get("REFERRAL_PRODUCTION_PERCENT", 2.0))
    cap = float(current_app.config.get("REFERRAL_PRODUCTION_CAP_PERCENT", 20.0))
    return min(referral_count * per, cap) / 100.0


def optimal_rate_with_bonus(bot: dict, referral_count: int, level: int | None = None) -> float:
    rank = C.RANKS[bot["rank"]]
    trait = bot.get("trait") or {}
    lvl = int(level if level is not None else bot.get("level", 1))
    return (
        float(rank["base_rate"])
        * level_multiplier(lvl)
        * float(trait.get("production_mult", 1.0))
        * (1.0 + _referral_bonus(referral_count))
    )


def _active_boost_multiplier(boosts: list[dict], ts: int) -> float:
    multiplier = 1.0
    for boost in boosts:
        if int(boost["expires_at"]) > ts:
            multiplier = max(multiplier, float(boost["multiplier"]))
    return multiplier


def decay_min_seconds(stats: dict[str, float], rates: dict[str, float]) -> int | None:
    """Seconds until the first vital crosses the critical threshold."""
    seconds: list[float] = []
    for stat in C.STATS:
        rate = rates[stat] / HOUR
        if rate <= 0:
            continue
        value = float(stats[stat])
        if value <= C.CRITICAL_THRESHOLD:
            return 0
        seconds.append((value - C.CRITICAL_THRESHOLD) / rate)
    if not seconds:
        return None
    return int(min(seconds))


# ---------------------------------------------------------------------------
# Derived views
# ---------------------------------------------------------------------------
def hydrate_bot(
    bot: dict,
    *,
    referral_count: int,
    boosts: list[dict],
    mentors: list[dict],
    timestamp: int,
) -> dict:
    """Turn a DB row into a client-safe bot object with interpolation rates."""
    trait = bot.get("trait")
    if trait is None:
        import json

        trait = json.loads(bot.get("trait_json") or "{}")
    bot["trait"] = trait
    rates = decay_rates(bot)
    optimal = optimal_rate_with_bonus(bot, referral_count, bot["level"])
    stats = {stat: float(bot[stat]) for stat in C.STATS}
    factor = care_multiplier(stats)
    boost_mult = _active_boost_multiplier(boosts, timestamp)
    mentor_xp = min(
        20.0, sum(float(m["xp_bonus_per_hour"]) for m in mentors)
    )

    status = bot["status"]
    awaken_remaining = max(0, int(bot["awaken_at"] or 0) - timestamp) if status == "awakening" else 0
    lifespan_remaining = (
        max(0, int(bot["dies_at"] or 0) - timestamp) if bot["dies_at"] else None
    )
    level = int(bot["level"])
    xp_needed = xp_needed_for_level(level) if level < C.MAX_BOT_LEVEL else 0
    current_rate = optimal * factor if status == "active" else 0.0
    care_state = "sleeping" if status == "awakening" else "stasis" if status == "stasis" else (
        "critical" if any(stats[s] < C.CRITICAL_THRESHOLD for s in C.STATS)
        else "optimal" if all(stats[s] >= C.OPTIMAL_THRESHOLD for s in C.STATS)
        else "degraded"
    )
    awaken_cost = 0
    if status == "awakening" and awaken_remaining > 0:
        hours = max(1, int((awaken_remaining + HOUR - 1) // HOUR))
        awaken_cost = hours * C.AWAKEN_COIN_COST_PER_HOUR
    data = {
        "id": bot["id"],
        "name": bot["name"],
        "species": bot["species"],
        "rank": bot["rank"],
        "rank_label": C.RANKS[bot["rank"]]["label"],
        "rank_color": C.RANKS[bot["rank"]]["color"],
        "trait": trait,
        "level": level,
        "xp": round(float(bot["xp"]), 2),
        "xp_needed": xp_needed,
        "stats": {stat: round(stats[stat], 3) for stat in C.STATS},
        "status": status,
        "slot_index": bot["slot_index"],
        "awaken_at": bot["awaken_at"],
        "awaken_remaining_seconds": awaken_remaining,
        "ads_speedup": int(bot["ads_speedup"] or 0),
        "lifespan_days": int(bot["lifespan_days"]),
        "dies_at": bot["dies_at"],
        "lifespan_remaining_seconds": lifespan_remaining,
        "total_mined": int(bot["total_mined"] or 0),
        "last_calculated_at": int(bot["last_calculated_at"] or timestamp),
        "activated_at": bot["activated_at"],
        "care_multiplier": round(factor, 4),
        "care_percent": round(factor * 100, 2),
        "optimal_rate_per_hour": round(optimal, 3),
        "current_rate_per_hour": round(current_rate, 3),
        "decay_per_hour": {stat: round(rates[stat], 4) for stat in C.STATS},
        "care_state": care_state,
        "awaken_coin_cost": awaken_cost,
        "critical_in_seconds": decay_min_seconds(stats, rates) if status == "active" else None,
        "xp_multiplier": round(
            float(trait.get("xp_mult", 1.0)) * boost_mult, 3
        ),
        "mentor_xp_per_hour": round(mentor_xp, 2),
        "trait_json": None,
    }
    return data


# ---------------------------------------------------------------------------
# The lazy simulation
# ---------------------------------------------------------------------------
def _simulate_active(
    bot: dict,
    from_ts: int,
    to_ts: int,
    *,
    referral_count: int,
    boosts: list[dict],
    mentor_xp: float,
) -> dict:
    """Integrate one active bot between two timestamps (no DB writes)."""
    state = bot.copy()
    state["trait"] = bot.get("trait")
    if state["trait"] is None:
        import json

        state["trait"] = json.loads(bot.get("trait_json") or "{}")

    trait = state["trait"]
    rates = decay_rates(state)
    stats = {stat: float(bot[stat]) for stat in C.STATS}
    xp = float(bot["xp"])
    level = int(bot["level"])
    pending = float(bot["pending_coins"])
    total_mined = int(bot["total_mined"] or 0)
    levels_gained = 0

    elapsed = max(0.0, float(to_ts - from_ts))
    if elapsed <= 0:
        state.update(
            {
                "pending_coins": pending,
                "levels_gained": 0,
                "stats_after": stats,
                "mined_this_sync": 0,
            }
        )
        return state

    steps = max(1, min(240, int(math.ceil(elapsed / HOUR))))
    dt_hours = elapsed / HOUR / steps
    base_referral = _referral_bonus(referral_count)

    for step in range(steps):
        step_ts = from_ts + int(elapsed * (step + 0.5) / steps)
        level_mult = level_multiplier(level)
        optimal = (
            C.RANKS[state["rank"]]["base_rate"]
            * level_mult
            * float(trait.get("production_mult", 1.0))
            * (1.0 + base_referral)
        )

        start_factor = care_multiplier(stats)
        # Decay first, then average the factor over the step so a bot that
        # crosses the critical threshold mid-step does not get free output.
        for stat in C.STATS:
            stats[stat] = max(0.0, stats[stat] - rates[stat] * dt_hours)
        end_factor = care_multiplier(stats)
        avg_factor = (start_factor + end_factor) / 2.0

        if avg_factor > 0:
            pending += optimal * avg_factor * dt_hours

        boost_mult = _active_boost_multiplier(boosts, step_ts)
        gain = (
            float(C.RANKS[state["rank"]]["xp_per_hour"])
            * float(trait.get("xp_mult", 1.0))
            * boost_mult
            * dt_hours
            + mentor_xp * dt_hours
        )
        xp, level, gained = apply_xp(xp, level, gain)
        levels_gained += gained

    mined = int(math.floor(pending))
    pending -= mined
    new_total = total_mined + mined

    state.update(
        {
            "oil": round(stats["oil"], 4),
            "battery": round(stats["battery"], 4),
            "maintenance": round(stats["maintenance"], 4),
            "xp": round(xp, 4),
            "level": level,
            "pending_coins": pending,
            "total_mined": new_total,
            "last_calculated_at": to_ts,
            "levels_gained": levels_gained,
            "mined_this_sync": mined,
        }
    )
    return state


def _bot_from_row(row: dict) -> dict:
    import json

    bot = dict(row)
    bot["trait"] = json.loads(bot.get("trait_json") or "{}")
    return bot


def _mentor_bonus(rank: str, level: int) -> float:
    base = float(C.RANKS[rank]["mentor_xp"])
    return round(base * (1.0 + 0.02 * max(0, level - 1)), 2)


def sync_user(user_id: int, timestamp: int | None = None) -> dict | None:
    """Apply all lazy calculations for a user and persist the new snapshot."""
    ts = int(timestamp if timestamp is not None else now_ts())
    with user_lock(user_id):
        user = db.query_one("SELECT * FROM users WHERE id=?", (user_id,))
        if not user:
            return None

        bots = [
            _bot_from_row(row)
            for row in db.query(
                "SELECT * FROM bots WHERE user_id=? AND status IN ('active','awakening')",
                (user_id,),
            )
        ]
        mentors = db.query(
            "SELECT rank, xp_bonus_per_hour FROM mentors WHERE user_id=?", (user_id,)
        )
        mentor_xp = min(20.0, sum(float(m["xp_bonus_per_hour"]) for m in mentors))
        boosts = db.query(
            "SELECT multiplier, expires_at FROM xp_boosts WHERE user_id=? AND expires_at>?",
            (user_id, ts),
        )
        referral_count = int(
            db.scalar("SELECT COUNT(*) FROM referrals WHERE inviter_id=?", (user_id,))
            or 0
        )

        updates: list[tuple] = []
        total_credit = 0
        new_mentors: list[tuple] = []

        for bot in bots:
            status = bot["status"]
            if status == "awakening":
                awaken_at = int(bot["awaken_at"] or 0)
                if ts < awaken_at:
                    continue
                # The 24h sleep ended: activate at awaken_at and simulate up to now.
                bot["status"] = "active"
                bot["activated_at"] = awaken_at
                bot["last_calculated_at"] = awaken_at
                bot["dies_at"] = awaken_at + int(bot["lifespan_days"]) * DAY
                # Fall through to active simulation.
                status = "active"

            if status != "active":
                continue

            start = int(bot["last_calculated_at"] or bot["activated_at"] or ts)
            start = min(max(start, int(bot["activated_at"] or start)), ts)
            dies_at = int(bot["dies_at"] or (start + int(bot["lifespan_days"]) * DAY))
            end = min(ts, dies_at)
            simulated = _simulate_active(
                bot,
                start,
                end,
                referral_count=referral_count,
                boosts=boosts,
                mentor_xp=mentor_xp,
            )

            simulated.setdefault("retired_at", None)
            mined = int(simulated["mined_this_sync"])
            total_credit += mined

            retired = ts >= dies_at
            if retired:
                simulated["status"] = "mentor"
                simulated["retired_at"] = dies_at
                simulated["slot_index"] = None
                new_mentors.append(
                    (
                        user_id,
                        bot["id"],
                        bot["name"],
                        bot["species"],
                        bot["rank"],
                        int(simulated["level"]),
                        _mentor_bonus(bot["rank"], int(simulated["level"])),
                        dies_at,
                        ts,
                    )
                )

            updates.append(
                (
                    simulated["oil"],
                    simulated["battery"],
                    simulated["maintenance"],
                    float(simulated["xp"]),
                    int(simulated["level"]),
                    float(simulated["pending_coins"]),
                    int(simulated["total_mined"]),
                    simulated["status"],
                    simulated["awaken_at"],
                    simulated["dies_at"],
                    simulated["activated_at"],
                    simulated["last_calculated_at"],
                    simulated["retired_at"],
                    simulated["slot_index"],
                    bot["id"],
                )
            )

        # Persist bots in one round-trip.
        if updates:
            db.execute_many(
                "UPDATE bots SET oil=?, battery=?, maintenance=?, xp=?, level=?, "
                "pending_coins=?, total_mined=?, status=?, awaken_at=?, dies_at=?, "
                "activated_at=?, last_calculated_at=?, retired_at=?, slot_index=? "
                "WHERE id=?",
                updates,
            )
        if new_mentors:
            db.execute_many(
                "INSERT INTO mentors"
                "(user_id, bot_id, name, species, rank, level, xp_bonus_per_hour, retired_at, created_at) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                new_mentors,
            )

        week_start = monday_of(ts)
        weekly = int(user["weekly_mined"] or 0)
        if user.get("week_start") != week_start:
            weekly = 0
        weekly += total_credit

        new_balance = int(user["balance"] or 0) + total_credit
        total_mined = int(user["total_mined"] or 0) + total_credit
        user_xp_gain = total_credit * 0.4
        new_user_xp = int(user["xp"] or 0) + int(user_xp_gain)
        user_level, _, _ = user_level_for_xp(new_user_xp)

        db.execute(
            "UPDATE users SET balance=?, total_mined=?, weekly_mined=?, week_start=?, "
            "xp=?, level=?, updated_at=? WHERE id=?",
            (
                new_balance,
                total_mined,
                weekly,
                week_start,
                new_user_xp,
                user_level,
                ts,
                user_id,
            ),
        )

        if total_credit > 0:
            import json

            db.execute(
                "INSERT INTO ledger(user_id, kind, amount, balance_after, meta_json, created_at) "
                "VALUES (?, 'mining', ?, ?, ?, ?)",
                (
                    user_id,
                    total_credit,
                    new_balance,
                    json.dumps({"bots": len(bots)}),
                    ts,
                ),
            )

        # Referral commission (paid to the inviter, not the referee).
        referrer_id = user.get("referred_by")
        if referrer_id and total_credit > 0:
            from flask import current_app

            pct = float(current_app.config.get("REFERRAL_COMMISSION_PERCENT", 5.0))
            commission = int(total_credit * pct / 100.0)
            if commission > 0:
                inviter = db.query_one(
                    "SELECT balance FROM users WHERE id=?", (referrer_id,)
                )
                if inviter:
                    inviter_balance = int(inviter["balance"] or 0) + commission
                    db.execute(
                        "UPDATE users SET balance=?, referral_earnings=referral_earnings+?, "
                        "updated_at=? WHERE id=?",
                        (inviter_balance, commission, ts, referrer_id),
                    )
                    db.execute(
                        "UPDATE referrals SET commission_total=commission_total+? "
                        "WHERE invitee_id=?",
                        (commission, user_id),
                    )
                    db.execute(
                        "INSERT INTO ledger(user_id, kind, amount, balance_after, meta_json, created_at) "
                        "VALUES (?, 'referral_commission', ?, ?, ?, ?)",
                        (
                            referrer_id,
                            commission,
                            inviter_balance,
                            json.dumps({"from_user": user_id}),
                            ts,
                        ),
                    )

        return db.query_one("SELECT * FROM users WHERE id=?", (user_id,))


def user_context(user_id: int, user: dict) -> dict:
    """Data needed to hydrate bots for the client."""
    mentors = db.query(
        "SELECT id, name, species, rank, level, xp_bonus_per_hour, retired_at "
        "FROM mentors WHERE user_id=? ORDER BY retired_at DESC",
        (user_id,),
    )
    referral_count = int(
        db.scalar("SELECT COUNT(*) FROM referrals WHERE inviter_id=?", (user_id,)) or 0
    )
    boosts = db.query(
        "SELECT boost_key, multiplier, expires_at FROM xp_boosts WHERE user_id=? AND expires_at>?",
        (user_id, now_ts()),
    )
    return {
        "mentors": mentors,
        "referral_count": referral_count,
        "boosts": boosts,
    }
