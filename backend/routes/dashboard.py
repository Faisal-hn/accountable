"""Dashboard and meta routes."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter

from backend.clock import today
from backend.dashboard import get_dashboard
from backend.db import get_engine
from backend.stages import STAGES, USUAL_PROBABILITY

router = APIRouter()


def _serialize_dt(value: Any) -> Any:
    if hasattr(value, "isoformat"):
        return value.isoformat()
    return value


def _serialize_entry(row: dict) -> dict:
    return {key: _serialize_dt(value) for key, value in row.items()}


@router.get("/meta")
def get_meta() -> dict:
    return {
        "stages": [
            {"name": name, "probability": USUAL_PROBABILITY[name]} for name in STAGES
        ],
        "today": today().isoformat(),
    }


@router.get("/dashboard")
def dashboard() -> dict:
    payload = get_dashboard(get_engine())
    return {
        **payload,
        "follow_ups": [_serialize_entry(item) for item in payload["follow_ups"]],
        "recent_activity": [
            _serialize_entry(item) for item in payload["recent_activity"]
        ],
    }
