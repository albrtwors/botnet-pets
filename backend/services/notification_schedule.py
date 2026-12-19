"""Compute next_alert_at / alert_reason for a user.

This is called from mutation endpoints (care/activate/claim) and on login.
It is intentionally cheap and best-effort: it uses the current in-memory/DB
bot snapshot and simple projections (no writes except by caller).

Rules (per product request):
- Consider active/awakening bots only (mentor/stasis don't need care alerts).
- Pick the soonest future event: awakening ready OR a vital reaching the
  "needs attention" threshold (~20%) based on decay rate.
- Add a small margin (0) for threshold crossing; threshold is already the margin.
- If nothing is due, next_alert_at is NULL.
"""
from __future__ import annotations

from typing import Any

from services import content as C
from utils.timeutil import HOUR, now as now_ts

# Alert when a vital is at/below this percent.
ALERT_THRESHOLD = 20.0
# Don't schedule alerts too far in the past/future noise; minimum 5 minutes.
MIN_DELAY = 5 * 60


def _seconds_until_threshold(value: float, decay_per_hour: float) -> int | None:
    if decay_per_hour <= 0:
        return None
    v = float(value)
    if v <= ALERT_THRESHOLD:
        return 0
    hours = (v - ALERT_THRESHOLD) / float(decay_per_hour)
    return max(0, int(hours * HOUR))


def compute_next_alert(bots: list[dict[str, Any]], ts: int | None = None) -> tuple[int | None, str | None]:
    t = int(ts or now_ts())
    best_at: int | None = None
    best_reason: str | None = None

    def consider(at: int | None, reason: str) -> None:
        nonlocal best_at, best_reason
        if at is None:
            return
        at = int(at)
        if at < t:
            at = t
        # Avoid immediate loops; if it's essentially now, keep it now.
        if best_at is None or at < best_at:
            best_at = at
            best_reason = reason

    for bot in bots:
        status = bot.get("status")
        if status == "awakening":
            awaken_at = int(bot.get("awaken_at") or 0)
            if awaken_at > 0:
                consider(awaken_at, "awakening")
            continue
        if status != "active":
            continue

        rank = str(bot.get("rank") or "common")
        rank_cfg = C.RANKS.get(rank) or C.RANKS["common"]
        decay = rank_cfg.get("decay") or {}

        for stat, reason in (("oil", "oil"), ("battery", "battery"), ("maintenance", "maintenance")):
            value = float(bot.get(stat) or 0)
            d = float(decay.get(stat) or 0)
            secs = _seconds_until_threshold(value, d)
            if secs is None:
                continue
            consider(t + secs, reason)

    if best_at is None:
        return None, None
    # If it's in the very near future, keep it (cron will pick it up). No floor.
    return best_at, best_reason


def refresh_user_alert(user_id: int, ts: int | None = None) -> tuple[int | None, str | None]:
    """Recompute and persist next_alert_at/alert_reason for a user."""
    from models import db

    t = int(ts or now_ts())
    bots = db.query(
        "SELECT status, rank, oil, battery, maintenance, awaken_at FROM bots WHERE user_id=? AND status IN ('active','awakening')",
        (user_id,),
    )
    next_at, reason = compute_next_alert(bots, t)
    db.execute(
        "UPDATE users SET next_alert_at=?, alert_reason=?, updated_at=? WHERE id=?",
        (next_at, reason, t, user_id),
    )
    return next_at, reason
