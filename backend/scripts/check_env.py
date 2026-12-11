"""Validate deployment environment variables without printing secrets.

Usage:
    python scripts/check_env.py --target backend --file .env.production
    python scripts/check_env.py --target frontend --file ../frontend/.env.production
    python scripts/check_env.py --target both \
        --file .env.production --frontend-file ../frontend/.env.production

Pull Vercel values first:
    npx vercel env pull .env.production --environment=production
"""
from __future__ import annotations

import argparse
import os
import re
import sys
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE_DIR))

RESULTS: list[tuple[str, str]] = []


def ok(message: str) -> None:
    RESULTS.append(("OK", message))


def warn(message: str) -> None:
    RESULTS.append(("WARN", message))


def fail(message: str) -> None:
    RESULTS.append(("FAIL", message))


def env(name: str, default: str = "") -> str:
    value = os.getenv(name, default).strip()
    if len(value) >= 2 and value[0] == value[-1] and value[0] in {'"', "'"}:
        value = value[1:-1].strip()
    return value


def check_backend() -> None:
    from config import Config

    print("Backend")

    if Config.IS_PRODUCTION:
        ok("FLASK_ENV=production")
    else:
        fail(f"FLASK_ENV is '{Config.ENV}', expected 'production' on Vercel.")

    if Config.DEBUG:
        fail("DEBUG is enabled. Set DEBUG=0 in production.")
    else:
        ok("DEBUG is disabled.")

    token = Config.TELEGRAM_BOT_TOKEN
    if not token:
        fail("TELEGRAM_BOT_TOKEN is missing.")
    elif not re.match(r"^\d{5,}:[A-Za-z0-9_-]{25,}$", token):
        fail("TELEGRAM_BOT_TOKEN is not a BotFather token (quotes/spaces/wrong bot?).")
    else:
        ok(f"TELEGRAM_BOT_TOKEN looks valid (bot id {token.split(':')[0]}).")

    if Config.TELEGRAM_BOT_USERNAME:
        ok(f"TELEGRAM_BOT_USERNAME=@{Config.TELEGRAM_BOT_USERNAME}")
    else:
        fail("TELEGRAM_BOT_USERNAME is missing.")

    if Config.TELEGRAM_WEBHOOK_SECRET:
        ok("TELEGRAM_WEBHOOK_SECRET is set (must match setWebhook secret_token).")
    else:
        fail("TELEGRAM_WEBHOOK_SECRET is empty; Stars webhooks will be rejected.")

    if Config.ALLOW_DEV_AUTH:
        fail("ALLOW_DEV_AUTH is enabled. Set it to 0.")
    else:
        ok("ALLOW_DEV_AUTH is disabled.")

    if Config.STARS_SIMULATION_MODE:
        fail("STARS_SIMULATION_MODE is enabled. Set it to 0.")
    else:
        ok("STARS_SIMULATION_MODE is disabled.")

    if Config.ADS_SIMULATED:
        warn("ADS_SIMULATED is enabled; ad rewards are not verified by an ad network.")
    else:
        ok("ADS_SIMULATED is disabled.")

    if Config.ADS_POSTBACK_SECRET:
        if Config.ADS_POSTBACK_SECRET.startswith("change-me") or len(Config.ADS_POSTBACK_SECRET) < 16:
            fail("ADS_POSTBACK_SECRET uses a weak value; use a long random string.")
        elif Config.ADS_REQUIRE_POSTBACK:
            ok("Ad rewards require a signed network postback.")
        else:
            warn(
                "ADS_POSTBACK_SECRET is set but ADS_REQUIRE_POSTBACK=0: client "
                "callbacks can still claim rewards without the network."
            )
    else:
        warn("ADS_POSTBACK_SECRET is empty; ads cannot be verified server-side.")

    db_url = Config.TURSO_DATABASE_URL
    if db_url.startswith("libsql://"):
        ok("TURSO_DATABASE_URL points to a remote Turso database.")
        if not Config.TURSO_AUTH_TOKEN:
            fail("TURSO_AUTH_TOKEN is missing for the remote database.")
        else:
            ok("TURSO_AUTH_TOKEN is set.")
    elif db_url.startswith("file:"):
        fail("TURSO_DATABASE_URL uses a local file; Vercel's filesystem is ephemeral.")
    else:
        fail("TURSO_DATABASE_URL is empty or malformed.")

    origins = Config.CORS_ORIGINS
    if not origins:
        fail("CORS_ORIGINS is empty.")
    for origin in origins:
        if not origin.startswith("https://"):
            fail(f"CORS_ORIGINS must use https on Vercel: {origin}")
        elif "localhost" in origin or "127.0.0.1" in origin:
            fail(f"CORS_ORIGINS contains a local origin: {origin}")
        elif origin.endswith("/"):
            warn(f"CORS_ORIGINS has a trailing slash: {origin}")
    if origins and all(o.startswith("https://") for o in origins):
        ok("CORS_ORIGINS are HTTPS origins.")

    for name in ("SECRET_KEY", "SESSION_SECRET"):
        value = str(getattr(Config, name, "") or "")
        if not value or value.startswith("dev-") or value.startswith("change-me"):
            fail(f"{name} still uses a default/dev value.")
        elif len(value) < 24:
            warn(f"{name} is shorter than 24 characters.")
        else:
            ok(f"{name} looks strong.")

    admin_key = Config.WITHDRAW_ADMIN_KEY
    if not admin_key or admin_key.startswith("change-me") or admin_key == "dev-admin-key":
        fail("WITHDRAW_ADMIN_KEY is missing or uses a known dev value.")
    elif len(admin_key) < 16:
        warn("WITHDRAW_ADMIN_KEY is shorter than 16 characters.")
    else:
        ok("WITHDRAW_ADMIN_KEY looks set.")

    if os.getenv("AUTO_MIGRATE", "1") not in {"0", "1"}:
        warn("AUTO_MIGRATE should be 0 or 1.")


def check_frontend() -> None:
    print("Frontend")
    api_url = env("NEXT_PUBLIC_API_URL")
    if not api_url:
        fail("NEXT_PUBLIC_API_URL is missing (it is baked in at build time).")
    elif not api_url.startswith("https://"):
        fail("NEXT_PUBLIC_API_URL must use https on Vercel.")
    elif api_url.rstrip("/").endswith("/api"):
        fail("NEXT_PUBLIC_API_URL must be the origin only, without a trailing /api.")
    else:
        ok(f"NEXT_PUBLIC_API_URL={api_url.rstrip('/')}")

    if env("NEXT_PUBLIC_DEV_AUTH") in {"1", "true", "yes", "on"}:
        fail("NEXT_PUBLIC_DEV_AUTH is enabled. Set it to 0 in production.")
    else:
        ok("NEXT_PUBLIC_DEV_AUTH is disabled.")

    app_url = env("NEXT_PUBLIC_APP_URL")
    if app_url and not app_url.startswith("https://"):
        warn("NEXT_PUBLIC_APP_URL should be the HTTPS Vercel frontend URL.")
    elif app_url:
        ok(f"NEXT_PUBLIC_APP_URL={app_url.rstrip('/')}")
    else:
        warn("NEXT_PUBLIC_APP_URL is empty (only used for metadata).")

    block_id = env("NEXT_PUBLIC_ADSGRAM_BLOCK_ID")
    simulated = env("NEXT_PUBLIC_ADS_SIMULATED") in {"1", "true", "yes", "on"}
    if block_id:
        ok("NEXT_PUBLIC_ADSGRAM_BLOCK_ID is set (real rewarded ads).")
    elif simulated:
        warn("Real ads are not configured; the Mini App uses the dev simulation.")
    else:
        fail("NEXT_PUBLIC_ADSGRAM_BLOCK_ID is empty and simulation is off: ads are disabled.")
    if simulated and block_id:
        warn("NEXT_PUBLIC_ADS_SIMULATED=1 is ignored when a block id exists, but set it to 0.")
    if env("NEXT_PUBLIC_ADS_DEBUG") in {"1", "true", "yes", "on"}:
        fail("NEXT_PUBLIC_ADS_DEBUG is enabled; Adsgram would serve test ads in production.")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--target", choices=("backend", "frontend", "both"), default="both")
    parser.add_argument("--file", dest="backend_file", help="Env file for the backend.")
    parser.add_argument("--frontend-file", help="Env file for the frontend.")
    args = parser.parse_args()

    if args.backend_file:
        load_dotenv(args.backend_file, override=True)
    if args.frontend_file:
        load_dotenv(args.frontend_file, override=True)

    if args.target in {"backend", "both"}:
        check_backend()
    if args.target in {"frontend", "both"}:
        check_frontend()

    print()
    for level, message in RESULTS:
        print(f"[{level}] {message}")
    failures = sum(1 for level, _ in RESULTS if level == "FAIL")
    warnings = sum(1 for level, _ in RESULTS if level == "WARN")
    print(f"\n{failures} failure(s), {warnings} warning(s).")
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
