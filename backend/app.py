from __future__ import annotations

import logging
import os
import re
from pathlib import Path

from flask import Flask, jsonify, request
from flask_cors import CORS

from config import Config
from models import db
from security.rate_limit import ip_guard
from utils.errors import register_error_handlers


def _deployment_warnings(app: Flask) -> None:
    """Surface common Vercel/production misconfigurations in the logs."""
    cfg = app.config
    if not cfg.get("IS_PRODUCTION"):
        return
    log = app.logger
    token = cfg.get("TELEGRAM_BOT_TOKEN") or ""
    if not token:
        log.error("TELEGRAM_BOT_TOKEN is empty: Telegram initData cannot be validated.")
    elif not re.match(r"^\d{5,}:[A-Za-z0-9_-]{25,}$", token):
        log.error(
            "TELEGRAM_BOT_TOKEN does not look like a BotFather token. "
            "Check for quotes, spaces or a token from a different bot."
        )
    if cfg.get("ALLOW_DEV_AUTH"):
        log.error("ALLOW_DEV_AUTH is enabled in production. Set it to 0.")
    if cfg.get("DEBUG"):
        log.error("DEBUG is enabled in production. Set DEBUG=0.")
    if cfg.get("STARS_SIMULATION_MODE"):
        log.error("STARS_SIMULATION_MODE is enabled in production. Set it to 0.")
    if cfg.get("ADS_SIMULATED"):
        log.warning(
            "ADS_SIMULATED is enabled: ad rewards are applied after a client-side "
            "timer instead of a real ad network callback."
        )
    if cfg.get("ADS_REQUIRE_POSTBACK") and not cfg.get("ADS_POSTBACK_SECRET"):
        log.error(
            "ADS_REQUIRE_POSTBACK is enabled but ADS_POSTBACK_SECRET is empty: "
            "ad rewards can never be confirmed."
        )
    if not cfg.get("ADS_POSTBACK_SECRET"):
        log.warning(
            "ADS_POSTBACK_SECRET is empty: ad views cannot be verified server-side "
            "by the ad network (client callback only)."
        )
    if not cfg.get("TELEGRAM_WEBHOOK_SECRET"):
        log.warning("TELEGRAM_WEBHOOK_SECRET is empty: Stars webhooks are only accepted on non-production.")
    if str(cfg.get("TURSO_DATABASE_URL", "")).startswith("file:"):
        log.error(
            "TURSO_DATABASE_URL uses a local file. Vercel's filesystem is ephemeral; "
            "use a libsql:// Turso database with TURSO_AUTH_TOKEN."
        )
    for origin in cfg.get("CORS_ORIGINS", []):
        if "localhost" in origin or "127.0.0.1" in origin:
            log.warning("CORS_ORIGINS still contains a local origin: %s", origin)
    for name in ("SECRET_KEY", "SESSION_SECRET"):
        value = str(cfg.get(name) or "")
        if not value or value.startswith("dev-") or value.startswith("change-me"):
            log.error("%s still uses a default/dev value.", name)


def create_app(config_object=Config) -> Flask:
    app = Flask(
        __name__,
        static_folder=None,
    )
    app.config.from_object(config_object)
    app.secret_key = app.config["SECRET_KEY"]
    app.config["MAX_CONTENT_LENGTH"] = 64 * 1024

    logging.basicConfig(
        level=getattr(logging, str(app.config.get("LOG_LEVEL", "INFO")).upper(), logging.INFO),
        format="%(asctime)s %(levelname)s %(name)s %(message)s",
    )
    _deployment_warnings(app)

    CORS(
        app,
        resources={r"/api/*": {"origins": app.config["CORS_ORIGINS"]}},
        allow_headers=[
            "Content-Type",
            "Authorization",
            "X-Telegram-Init-Data",
            "Idempotency-Key",
            "X-Admin-Key",
        ],
        methods=["GET", "POST", "OPTIONS"],
        max_age=86400,
    )

    register_error_handlers(app)

    from routes import admin, ads, auth, bots, health, me, notifications, rewards, shop, social, stars, webhooks, withdrawals

    for blueprint in (
        auth.bp,
        me.bp,
        bots.bp,
        shop.bp,
        rewards.bp,
        ads.bp,
        social.bp,
        stars.bp,
        withdrawals.bp,
        admin.bp,
        webhooks.bp,
        notifications.bp,
        health.bp,
    ):
        app.register_blueprint(blueprint, url_prefix="/api")

    app.teardown_appcontext(db.close_db)

    guard = ip_guard()
    # Server-to-server callbacks come from a single provider IP and carry their
    # own secret; the coarse per-IP guard would throttle them in production.
    callback_paths = {"/api/ads/postback", "/api/telegram/webhook"}

    @app.before_request
    def _guard():
        if (
            request.path.startswith("/api/")
            and request.method != "OPTIONS"
            and request.path not in callback_paths
        ):
            guard()

    @app.after_request
    def _headers(response):
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("Referrer-Policy", "no-referrer")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Cache-Control", "no-store")
        return response

    # Local/dev convenience: create schema at boot. Set AUTO_MIGRATE=0 in prod
    # if you prefer to run migrations as a separate deploy step.
    if os.getenv("AUTO_MIGRATE", "1").lower() in {"1", "true", "yes"}:
        with app.app_context():
            try:
                db.execute(
                    "CREATE TABLE IF NOT EXISTS schema_migrations("
                    "version TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)"
                )
                applied = db.apply_migrations()
                if applied:
                    app.logger.info("Applied %s database migration(s)", applied)
            except Exception:  # pragma: no cover - surface in logs, don't crash boot
                app.logger.exception("Database migration failed at startup")

    @app.get("/")
    def root():
        return jsonify(
            {
                "name": "Botnet Pets API",
                "status": "online",
                "docs": "/api/health",
            }
        )

    return app


app = create_app()
