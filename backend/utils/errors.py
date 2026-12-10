"""Consistent JSON errors for the API."""
from __future__ import annotations

from flask import jsonify
from werkzeug.exceptions import HTTPException


class ApiError(Exception):
    def __init__(self, message: str, status: int = 400, code: str = "bad_request"):
        super().__init__(message)
        self.message = message
        self.status = status
        self.code = code


def error_response(message: str, status: int = 400, code: str = "bad_request"):
    return jsonify({"error": {"code": code, "message": message}}), status


def register_error_handlers(app):
    @app.errorhandler(ApiError)
    def _api_error(exc: ApiError):  # pragma: no cover - simple mapping
        return error_response(exc.message, exc.status, exc.code)

    @app.errorhandler(404)
    def _not_found(_exc):
        return error_response("Ruta no encontrada.", 404, "not_found")

    @app.errorhandler(405)
    def _not_allowed(_exc):
        return error_response("Método no permitido.", 405, "method_not_allowed")

    @app.errorhandler(429)
    def _rate_limited(_exc):
        return error_response(
            "Demasiadas solicitudes. Espera un momento.", 429, "rate_limited"
        )

    @app.errorhandler(HTTPException)
    def _http_error(exc: HTTPException):
        return error_response(exc.description or "Error HTTP.", exc.code or 400, "http_error")

    @app.errorhandler(Exception)
    def _internal(exc):  # pragma: no cover - production safety net
        app.logger.exception("Unhandled error: %s", exc)
        return error_response("Error interno del servidor.", 500, "internal_error")
