"""Social: referral list, weekly and global leaderboards."""
from __future__ import annotations

from flask import current_app

from models import db
from services import content as C
from services import economy
from utils.timeutil import monday_of, now as now_ts


def leaderboard(ts: int | None = None, limit: int = 50) -> dict:
    ts = int(ts or now_ts())
    week_start = monday_of(ts)
    weekly = db.query(
        "SELECT id, username, first_name, photo_url, level, "
        "CASE WHEN week_start=? THEN weekly_mined ELSE 0 END AS score "
        "FROM users WHERE score > 0 ORDER BY score DESC, id ASC LIMIT ?",
        (week_start, limit),
    )
    global_rows = db.query(
        "SELECT id, username, first_name, photo_url, level, total_mined AS score "
        "FROM users WHERE total_mined > 0 ORDER BY total_mined DESC, id ASC LIMIT ?",
        (limit,),
    )
    return {
        "week_start": week_start,
        "weekly": [_public_entry(i + 1, row) for i, row in enumerate(weekly)],
        "global": [_public_entry(i + 1, row) for i, row in enumerate(global_rows)],
    }


def _public_entry(rank: int, row: dict) -> dict:
    return {
        "rank": rank,
        "user_id": row["id"],
        "username": row["username"],
        "first_name": row["first_name"],
        "photo_url": row["photo_url"],
        "level": int(row["level"] or 1),
        "score": int(row["score"] or 0),
    }


def social(user_id: int, ts: int | None = None) -> dict:
    ts = int(ts or now_ts())
    user = economy.sync_user(user_id, ts)
    invites = db.query(
        "SELECT r.id, r.created_at, r.bonus_paid, r.commission_total, "
        "u.username, u.first_name, u.photo_url, u.level, "
        "CASE WHEN r.bonus_paid > 0 THEN 1 ELSE 0 END AS activated "
        "FROM referrals r JOIN users u ON u.id=r.invitee_id "
        "WHERE r.inviter_id=? ORDER BY r.created_at DESC LIMIT 100",
        (user_id,),
    )
    total_bonus = sum(int(i["bonus_paid"] or 0) for i in invites)
    total_commission = sum(int(i["commission_total"] or 0) for i in invites)
    week_start = monday_of(ts)
    weekly_value = (
        int(user["weekly_mined"] or 0) if user.get("week_start") == week_start else 0
    )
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
    boards = leaderboard(ts)
    for board in ("weekly", "global"):
        for entry in boards[board]:
            entry["is_me"] = entry["user_id"] == user_id
    return {
        "referrals": {
            "count": len(invites),
            "earnings": int(user["referral_earnings"] or 0),
            "bonus_total": total_bonus,
            "commission_total": total_commission,
            "production_bonus_percent": min(
                len(invites)
                * float(current_app.config.get("REFERRAL_PRODUCTION_PERCENT", 2.0)),
                float(current_app.config.get("REFERRAL_PRODUCTION_CAP_PERCENT", 20.0)),
            ),
            "invitees": invites,
        },
        "me": {
            "weekly_rank": weekly_rank,
            "weekly_value": weekly_value,
            "global_rank": global_rank,
            "global_value": int(user["total_mined"] or 0),
        },
        "leaderboards": boards,
        "server_time": ts,
    }
