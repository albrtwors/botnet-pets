from __future__ import annotations

import logging
import os
from pathlib import Path

from flask import Flask, jsonify, request
from flask_cors import CORS

from config import Config
from models import db
from security.rate_limit import ip_guard
from utils.errors import register_error_handlers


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

    from routes import admin, ads, auth, bots, health, me, rewards, shop, social, stars, webhooks, withdrawals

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
        health.bp,
    ):
        app.register_blueprint(blueprint, url_prefix="/api")

    app.teardown_appcontext(db.close_db)

    guard = ip_guard()

    @app.before_request
    def _guard():
        if request.path.startswith("/api/") and request.method != "OPTIONS":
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
