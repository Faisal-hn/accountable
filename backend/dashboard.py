"""Dashboard figures, monthly charts, funnel, follow-ups, and recent activity."""

from __future__ import annotations

from calendar import month_abbr
from datetime import date

from sqlalchemy import select
from sqlalchemy.engine import Engine

from backend.activities import list_follow_ups, list_recent_activity
from backend.clock import today
from backend.schema import deals
from backend.stages import OPEN_STAGES, expected_revenue


def _add_months(year: int, month: int, delta: int) -> tuple[int, int]:
    """Shift a calendar month by ``delta`` months. Month is 1..12."""
    index = year * 12 + (month - 1) + delta
    return index // 12, index % 12 + 1


def _last_twelve_months(as_of: date) -> list[tuple[int, int]]:
    """Twelve calendar months ending with the month that contains ``as_of``."""
    months: list[tuple[int, int]] = []
    for offset in range(-11, 1):
        months.append(_add_months(as_of.year, as_of.month, offset))
    return months


def _month_key(year: int, month: int) -> str:
    return f"{year:04d}-{month:02d}"


def _month_label(month: int) -> str:
    return month_abbr[month]


def get_dashboard(engine: Engine) -> dict:
    """Return the full dashboard payload for ``GET /api/dashboard``."""
    as_of = today()
    month_keys = _last_twelve_months(as_of)
    month_set = set(month_keys)

    revenue_buckets = {
        key: {"month": _month_key(*key), "label": _month_label(key[1]), "value": 0}
        for key in month_keys
    }
    deals_buckets = {
        key: {"month": _month_key(*key), "label": _month_label(key[1]), "count": 0}
        for key in month_keys
    }

    funnel_acc: dict[str, dict[str, int]] = {
        stage: {"value": 0, "count": 0, "expected_revenue": 0} for stage in OPEN_STAGES
    }
    open_pipeline_value = 0
    open_count = 0
    expected_total = 0
    revenue_won = 0
    deals_won = 0

    with engine.connect() as conn:
        rows = conn.execute(select(deals)).fetchall()

    for row in rows:
        data = dict(row._mapping)
        stage = data["stage"]
        value = int(data["value"])
        probability = int(data["probability"])

        if stage in OPEN_STAGES:
            exp = expected_revenue(value, probability)
            open_pipeline_value += value
            open_count += 1
            expected_total += exp
            funnel_acc[stage]["value"] += value
            funnel_acc[stage]["count"] += 1
            funnel_acc[stage]["expected_revenue"] += exp
            continue

        if stage != "Won":
            continue
        close = data["close_date"]
        if close is None:
            continue
        if isinstance(close, date):
            close_date = close
        else:
            close_date = date.fromisoformat(str(close)[:10])
        key = (close_date.year, close_date.month)
        if key not in month_set:
            continue
        revenue_won += value
        deals_won += 1
        revenue_buckets[key]["value"] += value
        deals_buckets[key]["count"] += 1

    return {
        "revenue_won": revenue_won,
        "deals_won": deals_won,
        "open_pipeline_value": open_pipeline_value,
        "open_count": open_count,
        "expected_revenue": expected_total,
        "revenue_by_month": [revenue_buckets[key] for key in month_keys],
        "deals_by_month": [deals_buckets[key] for key in month_keys],
        "funnel": [
            {
                "stage": stage,
                "value": funnel_acc[stage]["value"],
                "count": funnel_acc[stage]["count"],
                "expected_revenue": funnel_acc[stage]["expected_revenue"],
            }
            for stage in OPEN_STAGES
        ],
        "follow_ups": list_follow_ups(engine),
        "recent_activity": list_recent_activity(engine, limit=10),
    }
