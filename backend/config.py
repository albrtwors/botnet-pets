"""Application configuration, loaded from environment variables."""
from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")
load_dotenv(BASE_DIR.parent / ".env")


def _str(name: str, default: str = "") -> str:
    """Read a string env var, trimming whitespace and accidental quotes.

    Vercel dashboards often keep a trailing newline or quotes when a value is
    pasted. Those break HMAC validation without being visible in the UI.
    """
    value = os.getenv(name, default).strip()
    if len(value) >= 2 and value[0] == value[-1] and value[0] in {'"', "'"}:
        value = value[1:-1].strip()
    return value


def _bool(name: str, default: bool = False) -> bool:
    return os.getenv(name, "1" if default else "0").strip().lower() in {
        "1",
        "true",
        "yes",
        "on",
    }


def _int(name: str, default: int) -> int:
    try:
        return int(os.getenv(name, str(default)))
    except (TypeError, ValueError):
        return default


def _float(name: str, default: float) -> float:
    try:
        return float(os.getenv(name, str(default)))
    except (TypeError, ValueError):
        return default


class Config:
    ENV = _str("FLASK_ENV", "development").lower()
    IS_PRODUCTION = ENV == "production"
    DEBUG = _bool("DEBUG", not IS_PRODUCTION)
    SECRET_KEY = _str("SECRET_KEY", "dev-secret-change-me")
    SESSION_SECRET = _str("SESSION_SECRET", "dev-session-secret-change-me")

    CORS_ORIGINS = [
        origin.strip().rstrip("/")
        for origin in os.getenv("CORS_ORIGINS", "http://localhost:3000").split(",")
        if origin.strip()
    ]

    TELEGRAM_BOT_TOKEN = _str("TELEGRAM_BOT_TOKEN")
    TELEGRAM_BOT_USERNAME = _str("TELEGRAM_BOT_USERNAME", "botnetpets_bot").lstrip("@")
    TELEGRAM_WEBHOOK_SECRET = _str("TELEGRAM_WEBHOOK_SECRET")
    TELEGRAM_MINIAPP_URL = _str("TELEGRAM_MINIAPP_URL")
    NOTIFY_CRON_SECRET = _str("NOTIFY_CRON_SECRET")
    NOTIFY_COOLDOWN_HOURS = _int("NOTIFY_COOLDOWN_HOURS", 24)
    NOTIFY_BATCH_SIZE = _int("NOTIFY_BATCH_SIZE", 50)
    INITDATA_MAX_AGE = _int("INITDATA_MAX_AGE", 86400)
    SESSION_TTL = _int("SESSION_TTL", 7 * 86400)
    ALLOW_DEV_AUTH = _bool("ALLOW_DEV_AUTH", not IS_PRODUCTION)

    TURSO_DATABASE_URL = _str("TURSO_DATABASE_URL", "file:backend/data/botnet.db")
    TURSO_AUTH_TOKEN = _str("TURSO_AUTH_TOKEN")

    WITHDRAW_THRESHOLD = _int("WITHDRAW_THRESHOLD", 1_000_000)
    WITHDRAW_FEE_PERCENT = _float("WITHDRAW_FEE_PERCENT", 5.0)
    WITHDRAW_MIN_AMOUNT = _int("WITHDRAW_MIN_AMOUNT", 1_000_000)
    WITHDRAW_RATE_TON_PER_MILLION = _float("WITHDRAW_RATE_TON_PER_MILLION", 12.5)
    WITHDRAW_ADMIN_KEY = _str("WITHDRAW_ADMIN_KEY")

    REFERRAL_SIGNUP_BONUS = _int("REFERRAL_SIGNUP_BONUS", 1000)
    REFERRAL_COMMISSION_PERCENT = _float("REFERRAL_COMMISSION_PERCENT", 5.0)
    REFERRAL_PRODUCTION_PERCENT = _float("REFERRAL_PRODUCTION_PERCENT", 2.0)
    REFERRAL_PRODUCTION_CAP_PERCENT = _float("REFERRAL_PRODUCTION_CAP_PERCENT", 20.0)

    ADS_ENABLED = _bool("ADS_ENABLED", True)
    ADS_MIN_WATCH_SECONDS = _int("ADS_MIN_WATCH_SECONDS", 15)
    ADS_DAILY_LIMIT = _int("ADS_DAILY_LIMIT", 40)
    ADS_COOLDOWN_SECONDS = _int("ADS_COOLDOWN_SECONDS", 3)
    ADS_SIMULATED = _bool("ADS_SIMULATED", not IS_PRODUCTION)
    # Real network configuration. `ADS_PROVIDER` is informational; the
    # postback secret is what allows server-side reward verification.
    ADS_PROVIDER = _str("ADS_PROVIDER", "adsgram").lower()
    ADS_POSTBACK_SECRET = _str("ADS_POSTBACK_SECRET")
    ADS_POSTBACK_MAX_AGE = _int("ADS_POSTBACK_MAX_AGE", 1800)
    ADS_REQUIRE_POSTBACK = _bool("ADS_REQUIRE_POSTBACK", False)

    STARS_GOLDEN_PRICE = _int("STARS_GOLDEN_PRICE", 1000)
    STARS_CELESTIAL_PRICE = _int("STARS_CELESTIAL_PRICE", 3000)
    STARS_SIMULATION_MODE = _bool("STARS_SIMULATION_MODE", not IS_PRODUCTION)

    LOG_LEVEL = os.getenv("LOG_LEVEL", "INFO")

    @classmethod
    def as_public_dict(cls) -> dict:
        """Safe values exposed to the Mini App through /api/me."""
        return {
            "env": cls.ENV,
            "withdraw": {
                "threshold": cls.WITHDRAW_THRESHOLD,
                "min_amount": cls.WITHDRAW_MIN_AMOUNT,
                "fee_percent": cls.WITHDRAW_FEE_PERCENT,
                "ton_per_million": cls.WITHDRAW_RATE_TON_PER_MILLION,
            },
            "referrals": {
                "signup_bonus": cls.REFERRAL_SIGNUP_BONUS,
                "commission_percent": cls.REFERRAL_COMMISSION_PERCENT,
                "production_percent": cls.REFERRAL_PRODUCTION_PERCENT,
                "production_cap_percent": cls.REFERRAL_PRODUCTION_CAP_PERCENT,
                "bot_username": cls.TELEGRAM_BOT_USERNAME,
            },
            "ads": {
                "enabled": cls.ADS_ENABLED,
                "min_watch_seconds": cls.ADS_MIN_WATCH_SECONDS,
                "daily_limit": cls.ADS_DAILY_LIMIT,
                "simulated": cls.ADS_SIMULATED,
                "provider": cls.ADS_PROVIDER,
                "server_verification": bool(cls.ADS_POSTBACK_SECRET),
                "require_postback": cls.ADS_REQUIRE_POSTBACK,
            },
            "stars": {
                "golden_price": cls.STARS_GOLDEN_PRICE,
                "celestial_price": cls.STARS_CELESTIAL_PRICE,
                "simulation": cls.STARS_SIMULATION_MODE,
            },
        }
