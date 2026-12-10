"""In-memory sliding-window rate limiting.

For a single Flask instance this is enough. If the backend is scaled
horizontally, point `RateLimiter` at Redis (see README) — the interface is
intentionally tiny.
"""
from __future__ import annotations

import threading
import time
from collections import defaultdict, deque
from functools import wraps
from typing import Callable

from flask import g, jsonify, request


class RateLimiter:
    def __init__(self) -> None:
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()
        self._last_cleanup = time.time()

    def allow(self, key: str, limit: int, window: int) -> tuple[bool, int]:
        now = time.time()
        with self._lock:
            bucket = self._hits[key]
            while bucket and bucket[0] <= now - window:
                bucket.popleft()
            if len(bucket) >= limit:
                retry = max(1, int(window - (now - bucket[0])))
                return False, retry
            bucket.append(now)
            self._cleanup(now)
            return True, 0

    def _cleanup(self, now: float) -> None:
        if now - self._last_cleanup < 300:
            return
        self._last_cleanup = now
        stale = [key for key, bucket in self._hits.items() if not bucket or bucket[-1] < now - 3600]
        for key in stale:
            self._hits.pop(key, None)


limiter = RateLimiter()


def _client_ip() -> str:
    forwarded = request.headers.get("X-Forwarded-For", "")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.remote_addr or "unknown"


def rate_limit(name: str, limit: int, window: int = 60):
    """Per authenticated user when available, otherwise per IP."""

    def decorator(fn: Callable):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            user_id = g.get("user_id")
            scope = f"u:{user_id}" if user_id else f"ip:{_client_ip()}"
            allowed, retry = limiter.allow(f"{name}:{scope}", limit, window)
            if not allowed:
                response = jsonify(
                    {
                        "error": {
                            "code": "rate_limited",
                            "message": f"Demasiadas solicitudes. Reintenta en {retry}s.",
                        }
                    }
                )
                response.status_code = 429
                response.headers["Retry-After"] = str(retry)
                return response
            return fn(*args, **kwargs)

        return wrapper

    return decorator


def ip_guard(limit: int = 300, window: int = 60):
    """Coarse global guard applied in before_request."""

    def check() -> None:
        allowed, retry = limiter.allow(f"global-ip:{_client_ip()}", limit, window)
        if not allowed:
            from utils.errors import ApiError

            raise ApiError(
                f"Demasiadas solicitudes desde tu red. Reintenta en {retry}s.",
                429,
                "rate_limited",
            )

    return check
