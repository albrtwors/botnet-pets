"""Time helpers. Everything on the wire uses Unix epoch seconds (UTC)."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

HOUR = 3600
DAY = 86400
WEEK = 7 * DAY


def now() -> int:
    return int(datetime.now(timezone.utc).timestamp())


def utc_date(ts: int | None = None) -> str:
    dt = datetime.fromtimestamp(ts if ts is not None else now(), timezone.utc)
    return dt.strftime("%Y-%m-%d")


def monday_of(ts: int | None = None) -> str:
    dt = datetime.fromtimestamp(ts if ts is not None else now(), timezone.utc)
    monday = dt - timedelta(days=dt.weekday())
    return monday.strftime("%Y-%m-%d")


def iso(ts: int | None) -> str | None:
    if ts is None:
        return None
    return datetime.fromtimestamp(ts, timezone.utc).isoformat(timespec="seconds")


def clamp(value: float, low: float, high: float) -> float:
    return max(low, min(high, value))


def ceil_int(value: float) -> int:
    return int(-(-value // 1))
