"""Player accounts: Telegram upsert, referrals and the main /api/me payload."""
from __future__ import annotations

import json
import re
import secrets
from typing import Any

from flask import current_app

from config import Config

from models import db
from services import ads as ads_service
from services import bots as bots_service
from services import content as C
from services import economy
from services import rewards
from security.initdata import TelegramIdentity
from utils.timeutil import HOUR, monday_of, now as now_ts, utc_date

CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
TON_ADDRESS_RE = re.compile(r"^(?:[EU]Q[A-Za-z0-9_\-]{46}|-?[01]:[0-9a-fA-F]{64})$")


def _generate_code() -> str:
    for _ in range(20):
        code = "".join(secrets.choice(CODE_ALPHABET) for _ in range(8))
        exists = db.scalar("SELECT 1 FROM users WHERE referral_code=?", (code,))
        if not exists:
            return code
    return secrets.token_hex(6).upper()


def _resolve_referrer(start_param: str | None) -> int | None:
    if not start_param:
        return None
    raw = start_param.strip()
    code = raw[4:] if raw.lower().startswith("ref_") else raw
    if not code:
        return None
    row = db.query_one("SELECT id FROM users WHERE referral_code=?", (code.upper(),))
    return int(row["id"]) if row else None


def ensure_user(
    identity: TelegramIdentity,
    start_param: str | None = None,
    timestamp: int | None = None,
) -> tuple[dict, bool]:
    ts = int(timestamp or now_ts())
    telegram_id = str(identity.telegram_id)
    existing = db.query_one("SELECT * FROM users WHERE telegram_id=?", (telegram_id,))
    if existing:
        db.execute(
            "UPDATE users SET username=?, first_name=?, last_name=?, photo_url=?, "
            "language_code=?, is_premium=?, last_seen_at=?, updated_at=? WHERE id=?",
            (
                identity.username,
                identity.first_name,
                identity.last_name,
                identity.photo_url,
                identity.language_code,
                1 if identity.is_premium else 0,
                ts,
                ts,
                existing["id"],
            ),
        )
        return (db.query_one("SELECT * FROM users WHERE id=?", (existing["id"],)) or existing), False

    referrer_id = _resolve_referrer(start_param or identity.start_param)
    referral_code = _generate_code()
    user_id = db.insert(
        "INSERT INTO users(telegram_id, username, first_name, last_name, photo_url, "
        "language_code, is_premium, referral_code, referred_by, week_start, "
        "last_seen_at, created_at, updated_at) "
        "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        (
            telegram_id,
            identity.username,
            identity.first_name,
            identity.last_name,
            identity.photo_url,
            identity.language_code,
            1 if identity.is_premium else 0,
            referral_code,
            referrer_id,
            monday_of(ts),
            ts,
            ts,
            ts,
        ),
    )
    db.execute(
        "INSERT OR IGNORE INTO user_slots(user_id, slot_index, source, acquired_at) "
        "VALUES (?, 1, 'starter', ?)",
        (user_id, ts),
    )
    if referrer_id and referrer_id != user_id:
        db.execute(
            "INSERT OR IGNORE INTO referrals(inviter_id, invitee_id, created_at) "
            "VALUES (?, ?, ?)",
            (referrer_id, user_id, ts),
        )
    # Welcome pull: one free normal robot in stasis.
    bots_service.grant_bot(user_id, "normal", ts)
    user = db.query_one("SELECT * FROM users WHERE id=?", (user_id,))
    return (user or {}), True


def user_public(user: dict, timestamp: int | None = None) -> dict:
    ts = int(timestamp or now_ts())
    level, xp_into, xp_needed = economy.user_level_for_xp(int(user["xp"] or 0))
    return {
        "id": user["id"],
        "telegram_id": user["telegram_id"],
        "username": user["username"],
        "first_name": user["first_name"] or "Rider",
        "last_name": user["last_name"],
        "photo_url": user["photo_url"],
        "is_premium": bool(user["is_premium"]),
        "balance": int(user["balance"] or 0),
        "total_mined": int(user["total_mined"] or 0),
        "weekly_mined": int(user["weekly_mined"] or 0),
        "level": level,
        "xp": int(user["xp"] or 0),
        "xp_into_level": xp_into,
        "xp_needed": xp_needed,
        "slots": int(user["slots"] or 1),
        "referral_code": user["referral_code"],
        "referral_earnings": int(user["referral_earnings"] or 0),
        "wallet_address": user["wallet_address"],
        "streak_day": int(user["streak_day"] or 0),
        "last_claim_date": user["last_claim_date"],
        "created_at": user["created_at"],
        "ad_count": int(user["ad_count"] or 0) if user.get("ad_day") == utc_date(ts) else 0,
        "ad_limit": int(current_app.config.get("ADS_DAILY_LIMIT", 40)),
    }


def build_me(user_id: int, timestamp: int | None = None) -> dict:
    ts = int(timestamp or now_ts())
    user = economy.sync_user(user_id, ts)
    if not user:
        from utils.errors import ApiError

        raise ApiError("Usuario no encontrado.", 404, "user_not_found")

    # Mark presence (lazy). Notification schedule is refreshed after bot hydration below.
    try:
        db.execute("UPDATE users SET last_seen_at=?, updated_at=? WHERE id=?", (ts, ts, user_id))
        user["last_seen_at"] = ts
    except Exception:
        pass

    ctx = economy.user_context(user_id, user)
    bot_rows = db.query(
        "SELECT * FROM bots WHERE user_id=? AND status != 'mentor' "
        "ORDER BY CASE status WHEN 'active' THEN 0 WHEN 'awakening' THEN 1 ELSE 2 END, id",
        (user_id,),
    )
    bots = []
    min_bot_id = min((int(row["id"]) for row in bot_rows), default=None)
    for row in bot_rows:
        row["trait"] = json.loads(row.get("trait_json") or "{}")
        hydrated = economy.hydrate_bot(
            row,
            referral_count=ctx["referral_count"],
            boosts=ctx["boosts"],
            mentors=ctx["mentors"],
            timestamp=ts,
        )
        hydrated["needs_name"] = bots_service.is_default_name(hydrated["name"])
        hydrated["is_initial"] = hydrated["id"] == min_bot_id
        bots.append(hydrated)

    first_activation_ready = not bots_service.has_activated_before(user_id)

    # Refresh notification schedule based on current bot state (best-effort).
    try:
        from services.notification_schedule import compute_next_alert

        next_at, reason = compute_next_alert(bots, ts)
        db.execute(
            "UPDATE users SET next_alert_at=?, alert_reason=? WHERE id=?",
            (next_at, reason, user_id),
        )
        user["next_alert_at"] = next_at
        user["alert_reason"] = reason
    except Exception:
        pass

    hourly = sum(
        float(b["current_rate_per_hour"]) for b in bots if b["status"] == "active"
    )
    optimal_hourly = sum(
        float(b["optimal_rate_per_hour"]) for b in bots if b["status"] == "active"
    )

    inventory_rows = db.query(
        "SELECT item_key, quantity FROM inventory WHERE user_id=? AND quantity>0", (user_id,)
    )
    inventory = {row["item_key"]: int(row["quantity"]) for row in inventory_rows}
    pieces = inventory.get(C.MACHINE_PIECE_KEY, 0)

    boosts = []
    for boost in ctx["boosts"]:
        meta = C.BOOSTS.get(boost["boost_key"], {})
        boosts.append(
            {
                "key": boost["boost_key"],
                "label": meta.get("label", boost["boost_key"]),
                "multiplier": float(boost["multiplier"]),
                "expires_at": int(boost["expires_at"]),
                "remaining_seconds": max(0, int(boost["expires_at"]) - ts),
            }
        )

    invites = db.query(
        "SELECT r.*, u.username, u.first_name, u.photo_url, u.level, "
        "CASE WHEN r.bonus_paid > 0 THEN 1 ELSE 0 END AS activated "
        "FROM referrals r JOIN users u ON u.id=r.invitee_id "
        "WHERE r.inviter_id=? ORDER BY r.created_at DESC LIMIT 25",
        (user_id,),
    )
    for invite in invites:
        invite["commission_total"] = int(invite["commission_total"] or 0)
        invite["bonus_paid"] = int(invite["bonus_paid"] or 0)

    week_start = monday_of(ts)
    weekly_value = int(user["weekly_mined"] or 0) if user.get("week_start") == week_start else 0
    weekly_rank = (
        int(
            db.scalar(
                "SELECT COUNT(*) FROM users WHERE "
                "(CASE WHEN week_start=? THEN weekly_mined ELSE 0 END) > ?",
                (week_start, weekly_value),
            )
            or 0
        )
        + 1
    )
    global_rank = (
        int(
            db.scalar(
                "SELECT COUNT(*) FROM users WHERE total_mined > ?",
                (int(user["total_mined"] or 0),),
            )
            or 0
        )
        + 1
    )

    cfg = current_app.config
    threshold = int(cfg.get("WITHDRAW_THRESHOLD", 1_000_000))
    fee_pct = float(cfg.get("WITHDRAW_FEE_PERCENT", 5.0))
    balance = int(user["balance"] or 0)
    fee = int(balance * fee_pct / 100.0) if balance >= threshold else 0
    withdrawals = db.query(
        "SELECT id, amount, fee, net_amount, wallet_address, status, tx_hash, created_at "
        "FROM withdrawals WHERE user_id=? ORDER BY id DESC LIMIT 5",
        (user_id,),
    )

    daily = rewards.daily_state(user, ts)
    ad_progress = ads_service.progress_for_user(user_id)
    next_slot = C.SLOT_PRICES.get(int(user["slots"] or 1) + 1) if int(user["slots"] or 1) < C.MAX_SLOTS else None

    referral_link = (
        f"https://t.me/{cfg.get('TELEGRAM_BOT_USERNAME', 'botnetpets_bot')}"
        f"?startapp=ref_{user['referral_code']}"
    )

    return {
        "server_time": ts,
        "user": user_public(user, ts),
        "bots": bots,
        "mentors": [
            {
                "id": m["id"],
                "name": m["name"],
                "species": m["species"],
                "rank": m["rank"],
                "rank_label": C.RANKS[m["rank"]]["label"],
                "level": int(m["level"]),
                "xp_bonus_per_hour": float(m["xp_bonus_per_hour"]),
                "retired_at": m["retired_at"],
            }
            for m in ctx["mentors"]
        ],
        "inventory": inventory,
        "machine_pieces": pieces,
        "boosts": boosts,
        "daily": daily,
        "referrals": {
            "count": ctx["referral_count"],
            "earnings": int(user["referral_earnings"] or 0),
            "code": user["referral_code"],
            "link": referral_link,
            "production_bonus_percent": min(
                ctx["referral_count"]
                * float(cfg.get("REFERRAL_PRODUCTION_PERCENT", 2.0)),
                float(cfg.get("REFERRAL_PRODUCTION_CAP_PERCENT", 20.0)),
            ),
            "invitees": invites,
        },
        "leaderboard": {
            "weekly_rank": weekly_rank,
            "weekly_value": weekly_value,
            "global_rank": global_rank,
            "global_value": int(user["total_mined"] or 0),
        },
        "withdrawal": {
            "threshold": threshold,
            "eligible": balance >= threshold,
            "fee_percent": fee_pct,
            "fee_estimate": fee,
            "net_estimate": balance - fee if balance >= threshold else 0,
            "ton_estimate": round(
                (balance / 1_000_000.0)
                * float(cfg.get("WITHDRAW_RATE_TON_PER_MILLION", 12.5)),
                3,
            ),
            "history": withdrawals,
            "wallet_connected": bool(user["wallet_address"]),
        },
        "stats": {
            "active_bots": sum(1 for b in bots if b["status"] == "active"),
            "awakening_bots": sum(1 for b in bots if b["status"] == "awakening"),
            "stasis_bots": sum(1 for b in bots if b["status"] == "stasis"),
            "mentors": len(ctx["mentors"]),
            "hourly_estimate": round(hourly, 2),
            "optimal_hourly": round(optimal_hourly, 2),
            "referral_count": ctx["referral_count"],
            "machine_pieces": pieces,
        },
        "free_roll_available": bots_service.free_roll_available(user_id),
        "first_activation_ready": first_activation_ready,
        "next_slot_price": next_slot,
        "ad_progress": ad_progress,
        "config": {
            **C.public_content(),
            "app": Config.as_public_dict(),
            "withdraw_threshold": threshold,
        },
    }


def set_wallet(user_id: int, address: str, timestamp: int | None = None) -> dict:
    from utils.errors import ApiError

    clean = (address or "").strip()
    if not TON_ADDRESS_RE.match(clean):
        raise ApiError(
            "Dirección TON inválida. Debe empezar por EQ/UQ o usar el formato 0:hex.",
            400,
            "invalid_wallet",
        )
    db.execute(
        "UPDATE users SET wallet_address=?, updated_at=? WHERE id=?",
        (clean, int(timestamp or now_ts()), user_id),
    )
    return {"wallet_address": clean}


def unlink_wallet(user_id: int, timestamp: int | None = None) -> dict:
    db.execute(
        "UPDATE users SET wallet_address=NULL, updated_at=? WHERE id=?",
        (int(timestamp or now_ts()), user_id),
    )
    return {"wallet_address": None}
