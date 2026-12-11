"""Server-issued ad sessions.

Anti-abuse layers:
  * random one-time token stored server-side
  * minimum watch time enforced against server clock
  * session expires, can only be completed by its owner
  * per-purpose validation (awakening, care items, daily double)
  * per-user cooldown, daily cap and limited concurrent sessions
  * reward applied exactly once (completed status + stored result)

In production replace the simulated timer with your ad network's server
postback (Adsgram, Monetag, Telegram Ads, etc.) and keep the same session API.
"""
from __future__ import annotations

import hmac
import json
import secrets

from flask import current_app

from models import db
from services import bots as bots_service
from services import content as C
from services import economy
from services import rewards
from utils.errors import ApiError
from utils.timeutil import now as now_ts, utc_date


def _cfg() -> dict:
    cfg = current_app.config
    return {
        "enabled": bool(cfg.get("ADS_ENABLED")),
        "min_seconds": int(cfg.get("ADS_MIN_WATCH_SECONDS", 15)),
        "daily_limit": int(cfg.get("ADS_DAILY_LIMIT", 40)),
        "cooldown": int(cfg.get("ADS_COOLDOWN_SECONDS", 3)),
        "provider": str(cfg.get("ADS_PROVIDER") or "adsgram"),
        "postback_secret": str(cfg.get("ADS_POSTBACK_SECRET") or ""),
        "postback_max_age": int(cfg.get("ADS_POSTBACK_MAX_AGE", 1800)),
        "require_postback": bool(cfg.get("ADS_REQUIRE_POSTBACK")),
    }


def _validate_target(user_id: int, purpose: str, target_key: str) -> dict:
    ts = now_ts()
    if purpose == "awaken":
        bot = db.query_one(
            "SELECT * FROM bots WHERE id=? AND user_id=?", (int(target_key), user_id)
        )
        if not bot:
            raise ApiError("Robot no encontrado.", 404, "bot_not_found")
        if bot["status"] != "awakening":
            raise ApiError("Ese robot no está despertando.", 409, "not_awakening")
        if int(bot["awaken_at"] or 0) <= ts:
            raise ApiError("El robot ya despertó.", 409, "already_awake")
        if int(bot["ads_speedup"] or 0) >= C.AWAKEN_MAX_ADS:
            raise ApiError(
                f"Límite de {C.AWAKEN_MAX_ADS} anuncios alcanzado para este despertar.",
                409,
                "awaken_ad_limit",
            )
        return {"bot_id": bot["id"], "remaining": int(bot["awaken_at"]) - ts}

    if purpose == "care_unlock":
        item = C.CARE_ITEMS.get(target_key)
        if not item or not item.get("ads"):
            raise ApiError("Ese ítem no se desbloquea con anuncios.", 400, "invalid_item")
        progress = db.query_one(
            "SELECT progress, target FROM ad_progress WHERE user_id=? AND progress_key=?",
            (user_id, f"care:{target_key}"),
        )
        return {
            "item_key": target_key,
            "target": int(item["ads"]),
            "progress": int(progress["progress"]) if progress else 0,
        }

    if purpose == "double_daily":
        claim = db.query_one(
            "SELECT * FROM daily_claims WHERE user_id=? AND claim_date=?",
            (user_id, target_key),
        )
        if not claim:
            raise ApiError("Primero reclama la recompensa diaria.", 409, "no_daily_claim")
        if int(claim["doubled"]):
            raise ApiError("La recompensa de hoy ya está duplicada.", 409, "already_doubled")
        if int(claim["double_ads_done"]) >= 3:
            raise ApiError("Ya completaste los anuncios para duplicar.", 409, "double_complete")
        return {
            "claim_date": target_key,
            "progress": int(claim["double_ads_done"]),
            "target": 3,
        }

    raise ApiError("Propósito de anuncio inválido.", 400, "invalid_ad_purpose")


def start_session(
    user_id: int, purpose: str, target_key: str, ip: str = "", timestamp: int | None = None
) -> dict:
    ts = int(timestamp or now_ts())
    cfg = _cfg()
    if not cfg["enabled"]:
        raise ApiError("El sistema de anuncios está deshabilitado.", 503, "ads_disabled")

    with economy.user_lock(user_id):
        economy.sync_user(user_id, ts)
        user = db.query_one("SELECT * FROM users WHERE id=?", (user_id,))
        if not user:
            raise ApiError("Usuario no encontrado.", 404)
        target = _validate_target(user_id, purpose, target_key)

        today = utc_date(ts)
        ad_day = user.get("ad_day")
        ad_count = int(user["ad_count"] or 0) if ad_day == today else 0
        if ad_count >= cfg["daily_limit"]:
            raise ApiError(
                "Alcanzaste el límite diario de anuncios. Vuelve mañana.",
                429,
                "ads_daily_limit",
            )
        last_ad = int(user["last_ad_at"] or 0)
        if last_ad and ts - last_ad < cfg["cooldown"]:
            raise ApiError(
                f"Espera {cfg['cooldown']}s antes de otro anuncio.", 429, "ads_cooldown"
            )

        # Expire stale sessions and cap concurrency.
        db.execute(
            "UPDATE ad_sessions SET status='expired' "
            "WHERE user_id=? AND status='pending' AND started_at < ?",
            (user_id, ts - 900),
        )
        pending = int(
            db.scalar(
                "SELECT COUNT(*) FROM ad_sessions WHERE user_id=? AND status='pending'",
                (user_id,),
            )
            or 0
        )
        if pending >= 3:
            raise ApiError(
                "Tienes demasiados anuncios abiertos. Termina uno primero.",
                429,
                "too_many_ad_sessions",
            )

        token = secrets.token_urlsafe(24)
        db.execute(
            "INSERT INTO ad_sessions(id, user_id, purpose, target_key, min_seconds, "
            "started_at, status, ip) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)",
            (token, user_id, purpose, str(target_key), cfg["min_seconds"], ts, ip),
        )
        db.execute(
            "UPDATE users SET last_ad_at=?, ad_day=?, ad_count=? WHERE id=?",
            (ts, today, ad_count, user_id),
        )

        return {
            "session_token": token,
            "purpose": purpose,
            "target": target,
            "min_seconds": cfg["min_seconds"],
            "expires_in": 900,
            "daily_ads_used": ad_count,
            "daily_ads_limit": cfg["daily_limit"],
        }


def _apply_effect(
    user_id: int, purpose: str, target_key: str, ts: int
) -> dict:
    if purpose == "awaken":
        bot = bots_service.apply_awaken_ad(user_id, int(target_key), ts)
        return {
            "kind": "awaken",
            "bot_id": bot["id"],
            "awaken_at": bot["awaken_at"],
            "ads_speedup": bot["ads_speedup"],
            "remaining_seconds": max(0, int(bot["awaken_at"]) - ts),
        }

    if purpose == "care_unlock":
        item = C.CARE_ITEMS[target_key]
        required = int(item["ads"])
        key = f"care:{target_key}"
        row = db.query_one(
            "SELECT * FROM ad_progress WHERE user_id=? AND progress_key=?", (user_id, key)
        )
        progress = int(row["progress"]) if row else 0
        progress += 1
        granted = False
        if progress >= required:
            progress = 0
            db.execute(
                "INSERT INTO inventory(user_id, item_key, quantity, updated_at) "
                "VALUES (?, ?, 1, ?) ON CONFLICT(user_id, item_key) DO UPDATE SET "
                "quantity=quantity+1, updated_at=excluded.updated_at",
                (user_id, target_key, ts),
            )
            granted = True
        db.execute(
            "INSERT INTO ad_progress(user_id, progress_key, progress, target, updated_at) "
            "VALUES (?, ?, ?, ?, ?) ON CONFLICT(user_id, progress_key) DO UPDATE SET "
            "progress=excluded.progress, target=excluded.target, updated_at=excluded.updated_at",
            (user_id, key, progress, required, ts),
        )
        return {
            "kind": "care_unlock",
            "item_key": target_key,
            "progress": progress,
            "target": required,
            "granted": granted,
        }

    if purpose == "double_daily":
        progress = rewards.increment_double_progress(user_id, target_key)
        return {
            "kind": "double_daily",
            "claim_date": target_key,
            "doubled": progress["doubled"],
            "double_ads_done": progress["double_ads_done"],
            "double_ads_required": progress.get("double_ads_required", 3),
            "double_granted": progress.get("granted"),
        }

    raise ApiError("Propósito inválido.", 400, "invalid_ad_purpose")


def complete_session(
    user_id: int,
    token: str,
    timestamp: int | None = None,
    *,
    verified_by_network: bool = False,
    provider_ref: str | None = None,
) -> dict:
    """Apply the reward for a watched ad exactly once.

    ``verified_by_network`` is only true when the call comes from a signed ad
    network postback. In that case the network already enforced the watch
    duration, so the local timer is not required.
    """
    ts = int(timestamp or now_ts())
    cfg = _cfg()
    if not cfg["enabled"]:
        raise ApiError("El sistema de anuncios está deshabilitado.", 503, "ads_disabled")

    with economy.user_lock(user_id):
        session = db.query_one(
            "SELECT * FROM ad_sessions WHERE id=? AND user_id=?", (token, user_id)
        )
        if not session:
            raise ApiError("Sesión de anuncio inválida.", 404, "ad_session_not_found")
        if session["status"] == "completed":
            return {
                "replayed": True,
                "session_token": token,
                "result": json.loads(session["result_json"] or "{}"),
            }
        if session["status"] != "pending":
            raise ApiError("La sesión de anuncio expiró.", 409, "ad_session_expired")

        if not verified_by_network:
            if cfg["require_postback"]:
                # The network will confirm this view with its postback. Do not
                # apply the reward from the client callback.
                return {
                    "replayed": False,
                    "session_token": token,
                    "pending_verification": True,
                    "result": {"kind": session["purpose"]},
                }
            elapsed = ts - int(session["started_at"])
            if elapsed < int(session["min_seconds"]):
                raise ApiError(
                    f"El anuncio aún no termina ({int(session['min_seconds']) - elapsed}s).",
                    409,
                    "ad_too_early",
                )
            if elapsed > 900:
                db.execute("UPDATE ad_sessions SET status='expired' WHERE id=?", (token,))
                raise ApiError("La sesión de anuncio expiró.", 409, "ad_session_expired")

        user = db.query_one("SELECT * FROM users WHERE id=?", (user_id,))
        today = utc_date(ts)
        ad_day = user.get("ad_day") if user else None
        ad_count = int(user["ad_count"] or 0) if user and ad_day == today else 0
        if ad_count >= cfg["daily_limit"]:
            raise ApiError(
                "Alcanzaste el límite diario de anuncios.", 429, "ads_daily_limit"
            )

        # Mark first so a replay can never duplicate the reward.
        cursor = db.execute(
            "UPDATE ad_sessions SET status='completed', completed_at=? "
            "WHERE id=? AND status='pending'",
            (ts, token),
        )
        if getattr(cursor, "rowcount", 1) == 0:
            fresh = db.query_one("SELECT * FROM ad_sessions WHERE id=?", (token,))
            if fresh and fresh["status"] == "completed":
                return {
                    "replayed": True,
                    "session_token": token,
                    "result": json.loads(fresh["result_json"] or "{}"),
                }
        if verified_by_network and provider_ref:
            db.execute(
                "INSERT OR IGNORE INTO ad_verifications"
                "(session_id, provider, provider_ref, created_at) VALUES (?, ?, ?, ?)",
                (token, cfg["provider"], provider_ref, ts),
            )
        db.execute(
            "UPDATE users SET ad_day=?, ad_count=?, last_ad_at=? WHERE id=?",
            (today, ad_count + 1, ts, user_id),
        )
        try:
            result = _apply_effect(user_id, session["purpose"], session["target_key"], ts)
        except ApiError:
            # Reward could not be applied (e.g. timer changed). Leave the
            # session completed to avoid replay, and surface the error.
            result = {"kind": session["purpose"], "error": "reward_not_applied"}
        db.execute(
            "UPDATE ad_sessions SET result_json=? WHERE id=?",
            (json.dumps(result, ensure_ascii=False), token),
        )
        db.execute(
            "INSERT INTO ad_events(user_id, day, purpose, completed_at, meta_json) "
            "VALUES (?, ?, ?, ?, ?)",
            (
                user_id,
                today,
                session["purpose"],
                ts,
                json.dumps(
                    {
                        "target": session["target_key"],
                        "result": result,
                        "provider": cfg["provider"] if verified_by_network else "client",
                        "provider_ref": provider_ref,
                    },
                    ensure_ascii=False,
                ),
            ),
        )
        return {
            "replayed": False,
            "session_token": token,
            "result": result,
            "daily_ads_used": ad_count + 1,
            "daily_ads_limit": cfg["daily_limit"],
        }


def complete_from_postback(
    telegram_id: str,
    secret: str,
    reward_id: str = "",
    timestamp: int | None = None,
) -> dict:
    """Complete the user's latest pending ad from a network postback.

    Adsgram/Monetag call a GET URL after the ad is watched. The URL carries a
    shared secret and the Telegram user id, never a session token. We match the
    most recent pending session inside a short window; the network call is
    authoritative for the watch duration.
    """
    ts = int(timestamp or now_ts())
    cfg = _cfg()
    if not cfg["enabled"]:
        raise ApiError("El sistema de anuncios está deshabilitado.", 503, "ads_disabled")
    expected = cfg["postback_secret"]
    if not expected:
        raise ApiError(
            "La verificación de anuncios no está configurada.", 503, "postback_disabled"
        )
    supplied = secret or ""
    if not hmac.compare_digest(expected, supplied):
        raise ApiError("Firma de postback inválida.", 403, "invalid_postback_secret")
    if not telegram_id:
        raise ApiError("Falta el id de Telegram.", 400, "missing_telegram_id")

    user = db.query_one(
        "SELECT * FROM users WHERE telegram_id=?", (str(telegram_id),)
    )
    if not user:
        return {"matched": False, "reason": "user_not_found"}

    if reward_id:
        provider_ref = f"{user['id']}:{reward_id}"
        existing = db.query_one(
            "SELECT s.* FROM ad_verifications v "
            "JOIN ad_sessions s ON s.id=v.session_id "
            "WHERE v.provider_ref=? AND s.user_id=? AND s.status='completed'",
            (provider_ref, user["id"]),
        )
        if existing:
            return {
                "matched": True,
                "replayed": True,
                "session_token": existing["id"],
                "result": json.loads(existing["result_json"] or "{}"),
            }
    else:
        provider_ref = None

    session = db.query_one(
        "SELECT * FROM ad_sessions WHERE user_id=? AND status='pending' "
        "AND started_at>=? ORDER BY started_at DESC LIMIT 1",
        (user["id"], ts - cfg["postback_max_age"]),
    )
    if not session:
        return {"matched": False, "reason": "no_pending_session"}

    result = complete_session(
        int(user["id"]),
        session["id"],
        ts,
        verified_by_network=True,
        provider_ref=provider_ref,
    )
    return {"matched": True, **result}


def session_status(user_id: int, token: str) -> dict:
    session = db.query_one(
        "SELECT * FROM ad_sessions WHERE id=? AND user_id=?", (token, user_id)
    )
    if not session:
        raise ApiError("Sesión de anuncio inválida.", 404, "ad_session_not_found")
    return {
        "session_token": token,
        "status": session["status"],
        "purpose": session["purpose"],
        "result": json.loads(session["result_json"] or "{}")
        if session["status"] == "completed"
        else None,
    }


def progress_for_user(user_id: int) -> dict[str, dict]:
    rows = db.query(
        "SELECT progress_key, progress, target FROM ad_progress WHERE user_id=?", (user_id,)
    )
    return {
        row["progress_key"]: {
            "progress": int(row["progress"]),
            "target": int(row["target"]),
        }
        for row in rows
    }
