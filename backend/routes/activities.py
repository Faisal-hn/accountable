"""Thin activity HTTP routes."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, HTTPException

from backend.activities import (
    ActivityError,
    ActivityNotFound,
    create_activity,
    delete_activity,
    update_activity,
)
from backend.db import get_engine
from backend.payloads import ActivityCreate, ActivityUpdate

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
def post_one(body: ActivityCreate) -> dict:
    try:
        kwargs: dict[str, Any] = {
            "description": body.description,
            "occurred_at": body.occurred_at,
        }
        if "type" in body.model_fields_set:
            kwargs["type"] = body.type
        if "follow_up_date" in body.model_fields_set:
            kwargs["follow_up_date"] = body.follow_up_date
        if "follow_up_done" in body.model_fields_set:
            kwargs["follow_up_done"] = body.follow_up_done
        if "contact_id" in body.model_fields_set:
            kwargs["contact_id"] = _optional_int(body.contact_id, "contact_id")
        if "deal_id" in body.model_fields_set:
            kwargs["deal_id"] = _optional_int(body.deal_id, "deal_id")
        # Neither parent key present still means neither parent
        if "contact_id" not in body.model_fields_set and "deal_id" not in body.model_fields_set:
            kwargs["contact_id"] = None
            kwargs["deal_id"] = None
        return _serialize(create_activity(get_engine(), **kwargs))
    except ActivityError as exc:
        raise _validation(exc) from None


@router.patch("/{activity_id}")
def patch_one(activity_id: int, body: ActivityUpdate) -> dict:
    kwargs: dict[str, Any] = {}
    try:
        if "type" in body.model_fields_set:
            kwargs["type"] = body.type
        if "description" in body.model_fields_set:
            kwargs["description"] = body.description
        if "occurred_at" in body.model_fields_set:
            kwargs["occurred_at"] = body.occurred_at
        if "follow_up_date" in body.model_fields_set:
            kwargs["follow_up_date"] = body.follow_up_date
        if "follow_up_done" in body.model_fields_set:
            kwargs["follow_up_done"] = body.follow_up_done
        if "contact_id" in body.model_fields_set:
            kwargs["contact_id"] = _optional_int(body.contact_id, "contact_id")
        if "deal_id" in body.model_fields_set:
            kwargs["deal_id"] = _optional_int(body.deal_id, "deal_id")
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
