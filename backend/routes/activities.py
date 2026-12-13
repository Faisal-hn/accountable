"""Thin activity HTTP routes."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, HTTPException, Request

from backend.activities import (
    ActivityError,
    ActivityNotFound,
    create_activity,
    delete_activity,
    update_activity,
)
from backend.db import get_engine

router = APIRouter(prefix="/activities", tags=["activities"])


def _serialize_dt(value: Any) -> Any:
    if hasattr(value, "isoformat"):
        return value.isoformat()
    return value


def _serialize(row: dict) -> dict:
    return {key: _serialize_dt(value) for key, value in row.items()}


def _not_found() -> HTTPException:
    return HTTPException(status_code=404, detail="Activity not found")


def _validation(exc: ActivityError) -> HTTPException:
    return HTTPException(status_code=422, detail=exc.fields)


def _optional_int(raw: Any, field: str) -> int | None:
    if raw is None or raw == "":
        return None
    if isinstance(raw, bool) or not isinstance(raw, int):
        raise ActivityError({field: "Must be a whole number or null"})
    return raw


@router.post("")
async def post_one(request: Request) -> dict:
    raw = await request.json()
    if not isinstance(raw, dict):
        raise HTTPException(status_code=422, detail={"body": "Expected a JSON object"})
    try:
        kwargs: dict[str, Any] = {
            "description": raw.get("description"),
            "occurred_at": raw.get("occurred_at"),
        }
        if "type" in raw:
            kwargs["type"] = raw.get("type")
        if "follow_up_date" in raw:
            kwargs["follow_up_date"] = raw.get("follow_up_date")
        if "follow_up_done" in raw:
            kwargs["follow_up_done"] = raw.get("follow_up_done")
        if "contact_id" in raw:
            kwargs["contact_id"] = _optional_int(raw.get("contact_id"), "contact_id")
        if "deal_id" in raw:
            kwargs["deal_id"] = _optional_int(raw.get("deal_id"), "deal_id")
        # Neither parent key present still means neither parent
        if "contact_id" not in raw and "deal_id" not in raw:
            kwargs["contact_id"] = None
            kwargs["deal_id"] = None
        return _serialize(create_activity(get_engine(), **kwargs))
    except ActivityError as exc:
        raise _validation(exc) from None


@router.patch("/{activity_id}")
async def patch_one(activity_id: int, request: Request) -> dict:
    raw = await request.json()
    if not isinstance(raw, dict):
        raise HTTPException(status_code=422, detail={"body": "Expected a JSON object"})
    kwargs: dict[str, Any] = {}
    try:
        if "type" in raw:
            kwargs["type"] = raw["type"]
        if "description" in raw:
            kwargs["description"] = raw["description"]
        if "occurred_at" in raw:
            kwargs["occurred_at"] = raw["occurred_at"]
        if "follow_up_date" in raw:
            kwargs["follow_up_date"] = raw["follow_up_date"]
        if "follow_up_done" in raw:
            kwargs["follow_up_done"] = raw["follow_up_done"]
        if "contact_id" in raw:
            kwargs["contact_id"] = _optional_int(raw.get("contact_id"), "contact_id")
        if "deal_id" in raw:
            kwargs["deal_id"] = _optional_int(raw.get("deal_id"), "deal_id")
        return _serialize(update_activity(get_engine(), activity_id, **kwargs))
    except ActivityNotFound:
        raise _not_found() from None
    except ActivityError as exc:
        raise _validation(exc) from None


@router.delete("/{activity_id}")
def delete_one(activity_id: int) -> dict:
    try:
        return _serialize(delete_activity(get_engine(), activity_id))
    except ActivityNotFound:
        raise _not_found() from None
