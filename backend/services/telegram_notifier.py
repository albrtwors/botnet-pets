"""Telegram DM notifications for Botnet Pets.

Designed for lazy/serverless execution (Vercel): a cron hits an internal
endpoint which drains a small batch. No resident worker/process is required.

Safety rules:
- Never sends if user opted out or bot is blocked (403).
- Respects a per-user cooldown (last_dm_sent_at).
- Handles Telegram 429 retry_after by stopping the batch cleanly.
- Messages focus on game mechanics (care/production/events), not ads.
"""
from __future__ import annotations

import json
import logging
import time
import urllib.error
import urllib.request
from typing import Any

from flask import current_app

from models import db
from utils.timeutil import now as now_ts

log = logging.getLogger(__name__)

# Keep reasons explicit so scheduling is idempotent and debuggable.
REASON_OIL = "oil"
REASON_BATTERY = "battery"
REASON_MAINTENANCE = "maintenance"
REASON_AWAKEN = "awakening"
REASON_IDLE = "idle_return"
REASON_NEWS = "news"

REASON_LABEL = {
    REASON_OIL: "aceite",
    REASON_BATTERY: "batería",
    REASON_MAINTENANCE: "mantenimiento",
    REASON_AWAKEN: "despertar",
    REASON_IDLE: "regreso",
    REASON_NEWS: "novedad",
}


def _cfg() -> dict:
    cfg = current_app.config
    return {
        "token": str(cfg.get("TELEGRAM_BOT_TOKEN") or ""),
        "miniapp_url": str(cfg.get("TELEGRAM_MINIAPP_URL") or ""),
        "bot_username": str(cfg.get("TELEGRAM_BOT_USERNAME") or "botnetpets_bot"),
        "cooldown_hours": max(1, int(cfg.get("NOTIFY_COOLDOWN_HOURS", 24))),
        "batch_size": max(1, min(int(cfg.get("NOTIFY_BATCH_SIZE", 50)), 100)),
    }


def miniapp_url() -> str:
    cfg = _cfg()
    if cfg["miniapp_url"]:
        return cfg["miniapp_url"].rstrip("/")
    # Fallback: direct Mini App link format. User should set TELEGRAM_MINIAPP_URL
    # to the exact short_name link from BotFather for best reliability.
    return f"https://t.me/{cfg['bot_username']}/app"


def _inline_keyboard() -> dict:
    return {
        "inline_keyboard": [
            [
                {
                    "text": "🤖 Abrir Botnet Pets",
                    "url": miniapp_url(),
                }
            ]
        ]
    }


def _message_for_reason(reason: str | None, bot_name: str | None = None) -> str:
    name = bot_name or "tu robot"
    if reason == REASON_OIL:
        return (
            f"🛢️ {name} se está quedando sin aceite.\n"
            "Si baja demasiado, su producción cae fuerte. Pásate a cuidarlo para mantener la minería activa."
        )
    if reason == REASON_BATTERY:
        return (
            f"🔋 {name} tiene la batería baja.\n"
            "Recárgalo para evitar que la producción se detenga."
        )
    if reason == REASON_MAINTENANCE:
        return (
            f"🛠️ {name} necesita mantenimiento.\n"
            "Un ajuste a tiempo mantiene su rendimiento y evita paradas."
        )
    if reason == REASON_AWAKEN:
        return (
            f"⚡ {name} ya debería estar listo para activarse.\n"
            "Entra al salón para ponerlo a minar."
        )
    # idle_return / fallback
    return (
        "🤖 Tus robots de Botnet Pets te extrañan.\n"
        "Pasa a revisar sus niveles y mantén la producción en marcha."
    )


def send_dm(telegram_id: str | int, text: str, *, reason: str | None = None) -> dict[str, Any]:
    """Send a Telegram DM. Returns a normalized result dict."""
    cfg = _cfg()
    token = cfg["token"]
    if not token:
        return {"ok": False, "error": "missing_bot_token"}
    if not telegram_id:
        return {"ok": False, "error": "missing_telegram_id"}

    payload = {
        "chat_id": str(telegram_id),
        "text": text,
        "disable_web_page_preview": True,
        "reply_markup": _inline_keyboard(),
    }
    url = f"https://api.telegram.org/bot{token}/sendMessage"
    body = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=body,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            data = json.loads(resp.read().decode("utf-8") or "{}")
            if data.get("ok"):
                return {"ok": True}
            return {"ok": False, "error": data.get("description") or "telegram_error"}
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", errors="replace")
        try:
            data = json.loads(raw)
        except Exception:
            data = {}
        description = str(data.get("description") or raw or e.reason)
        retry_after = None
        params = data.get("parameters") or {}
        if isinstance(params, dict) and params.get("retry_after") is not None:
            try:
                retry_after = int(params.get("retry_after"))
            except Exception:
                retry_after = None
        if e.code == 403:
            return {"ok": False, "blocked": True, "error": description}
        if e.code == 429:
            return {"ok": False, "rate_limited": True, "retry_after": retry_after, "error": description}
        return {"ok": False, "error": description, "status": e.code}
    except Exception as e:  # network/timeout etc.
        return {"ok": False, "error": str(e)}


def mark_sent(user_id: int, *, reason: str | None, ts: int | None = None, clear_alert: bool = False) -> None:
    t = int(ts or now_ts())
    if clear_alert:
        db.execute(
            "UPDATE users SET last_dm_sent_at=?, next_alert_at=NULL, alert_reason=NULL, updated_at=? WHERE id=?",
            (t, t, user_id),
        )
    else:
        db.execute(
            "UPDATE users SET last_dm_sent_at=?, updated_at=? WHERE id=?",
            (t, t, user_id),
        )


def mark_blocked(user_id: int, ts: int | None = None) -> None:
    t = int(ts or now_ts())
    db.execute(
        "UPDATE users SET bot_blocked=1, last_dm_sent_at=?, updated_at=? WHERE id=?",
        (t, t, user_id),
    )


def set_opt_out(telegram_id: str | int, opt_out: bool, ts: int | None = None) -> bool:
    t = int(ts or now_ts())
    row = db.query_one("SELECT id FROM users WHERE telegram_id=?", (str(telegram_id),))
    if not row:
        return False
    db.execute(
        "UPDATE users SET notify_opt_out=?, updated_at=? WHERE id=?",
        (1 if opt_out else 0, t, row["id"]),
    )
    return True


def _pick_bot_name(user_id: int) -> str | None:
    row = db.query_one(
        "SELECT name FROM bots WHERE user_id=? AND status IN ('active','awakening','stasis') "
        "ORDER BY CASE status WHEN 'active' THEN 0 WHEN 'awakening' THEN 1 ELSE 2 END, id LIMIT 1",
        (user_id,),
    )
    return row["name"] if row else None


def _due_users(ts: int, limit: int, cooldown_hours: int) -> list[dict]:
    cooldown_sec = cooldown_hours * 3600
    cooldown_before = ts - cooldown_sec
    idle_before = ts - 24 * 3600
    # Due if: care/awaken alert is due OR user has been idle >=24h.
    # Never DM users with no last_seen_at? (they never opened) - skip to avoid spam.
    return db.query(
        """
        SELECT id, telegram_id, next_alert_at, alert_reason, last_seen_at, last_dm_sent_at
        FROM users
        WHERE COALESCE(bot_blocked,0)=0
          AND COALESCE(notify_opt_out,0)=0
          AND telegram_id IS NOT NULL
          AND last_seen_at IS NOT NULL
          AND (last_dm_sent_at IS NULL OR last_dm_sent_at <= ?)
          AND (
                (next_alert_at IS NOT NULL AND next_alert_at <= ?)
             OR (last_seen_at <= ?)
          )
        ORDER BY
          CASE WHEN next_alert_at IS NOT NULL AND next_alert_at <= ? THEN 0 ELSE 1 END,
          COALESCE(next_alert_at, last_seen_at) ASC
        LIMIT ?
        """,
        (cooldown_before, ts, idle_before, ts, limit),
    )


def notify_tick(ts: int | None = None, limit: int | None = None) -> dict[str, Any]:
    """Process one small batch of due notifications. Safe to call from cron."""
    t = int(ts or now_ts())
    cfg = _cfg()
    batch_limit = max(1, min(int(limit or cfg["batch_size"]), 100))
    users = _due_users(t, batch_limit, cfg["cooldown_hours"])
    summary = {
        "ok": True,
        "checked": len(users),
        "sent": 0,
        "blocked": 0,
        "skipped": 0,
        "errors": 0,
        "rate_limited": False,
        "details": [],
    }

    for user in users:
        user_id = int(user["id"])
        telegram_id = user["telegram_id"]
        reason = user.get("alert_reason")
        next_alert_at = user.get("next_alert_at")
        last_seen_at = int(user.get("last_seen_at") or 0)

        # Decide reason at send time (state may have changed since scheduling).
        if next_alert_at is not None and int(next_alert_at) <= t:
            send_reason = reason or REASON_OIL
        elif last_seen_at and last_seen_at <= t - 24 * 3600:
            # Don't send an "idle return" if there's a future care alert scheduled.
            if next_alert_at is not None and int(next_alert_at) > t:
                summary["skipped"] += 1
                continue
            send_reason = REASON_IDLE
        else:
            summary["skipped"] += 1
            continue

        bot_name = _pick_bot_name(user_id)
        text = _message_for_reason(send_reason, bot_name)
        result = send_dm(telegram_id, text, reason=send_reason)

        if result.get("ok"):
            # For idle reminders clear the alert only if it was an alert; keep next_alert_at
            # unless it was the due one. Idle reminders just bump last_dm_sent_at.
            clear_alert = bool(next_alert_at is not None and int(next_alert_at) <= t)
            mark_sent(user_id, reason=send_reason, ts=t, clear_alert=clear_alert)
            summary["sent"] += 1
            summary["details"].append({"user_id": user_id, "reason": send_reason, "status": "sent"})
            continue

        if result.get("blocked"):
            mark_blocked(user_id, ts=t)
            summary["blocked"] += 1
            summary["details"].append({"user_id": user_id, "reason": send_reason, "status": "blocked"})
            continue

        if result.get("rate_limited"):
            summary["rate_limited"] = True
            summary["errors"] += 1
            summary["details"].append(
                {
                    "user_id": user_id,
                    "reason": send_reason,
                    "status": "rate_limited",
                    "retry_after": result.get("retry_after"),
                }
            )
            # Stop batch to respect Telegram limits.
            break

        summary["errors"] += 1
        summary["details"].append(
            {"user_id": user_id, "reason": send_reason, "status": "error", "error": result.get("error")}
        )

    return summary


def broadcast(text: str, *, limit: int = 50, offset: int = 0, ts: int | None = None) -> dict[str, Any]:
    """Send a news/broadcast DM to a paginated batch of eligible users."""
    t = int(ts or now_ts())
    clean = (text or "").strip()
    if not clean:
        return {"ok": False, "error": "empty_text"}
    limit = max(1, min(int(limit), 100))
    offset = max(0, int(offset))
    rows = db.query(
        """
        SELECT id, telegram_id FROM users
        WHERE COALESCE(bot_blocked,0)=0
          AND COALESCE(notify_opt_out,0)=0
          AND telegram_id IS NOT NULL
        ORDER BY id ASC
        LIMIT ? OFFSET ?
        """,
        (limit, offset),
    )
    summary = {
        "ok": True,
        "offset": offset,
        "limit": limit,
        "checked": len(rows),
        "sent": 0,
        "blocked": 0,
        "errors": 0,
        "rate_limited": False,
        "next_offset": offset + len(rows),
        "done": len(rows) < limit,
    }
    for i, row in enumerate(rows):
        result = send_dm(row["telegram_id"], clean, reason=REASON_NEWS)
        if result.get("ok"):
            db.execute(
                "UPDATE users SET last_dm_sent_at=?, updated_at=? WHERE id=?",
                (t, t, int(row["id"])),
            )
            summary["sent"] += 1
        elif result.get("blocked"):
            mark_blocked(int(row["id"]), ts=t)
            summary["blocked"] += 1
        elif result.get("rate_limited"):
            summary["rate_limited"] = True
            summary["errors"] += 1
            summary["next_offset"] = offset + i  # retry this index
            summary["done"] = False
            break
        else:
            summary["errors"] += 1
        # Gentle pacing to avoid 429 on larger batches.
        if i < len(rows) - 1:
            time.sleep(0.05)
    return summary
