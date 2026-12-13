"""Thin deal HTTP routes, including POST /deals/{id}/move."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, HTTPException

from backend.activities import DealNotFound as TimelineDealNotFound
from backend.activities import deal_timeline
from backend.db import get_engine
from backend.deals import (
    DealError,
    DealNotFound,
    create_deal,
    delete_deal,
    delete_preview,
    get_deal,
    list_deals,
    move_deal,
    update_deal,
)
from backend.payloads import DealCreate, DealMove, DealUpdate

router = APIRouter(prefix="/deals", tags=["deals"])


def _serialize_dt(value: Any) -> Any:
    if hasattr(value, "isoformat"):
        return value.isoformat()
    return value


def _serialize(row: dict) -> dict:
    out: dict = {}
    for key, value in row.items():
        if key.startswith("_"):
            continue
        if key == "deal" and isinstance(value, dict):
            out[key] = _serialize(value)
        elif key == "columns" and isinstance(value, dict):
            out[key] = value
        else:
            out[key] = _serialize_dt(value)
    return out


def _serialize_timeline(entries: list[dict]) -> list[dict]:
    return [{key: _serialize_dt(value) for key, value in entry.items()} for entry in entries]


def _not_found() -> HTTPException:
    return HTTPException(status_code=404, detail="Deal not found")


def _validation(exc: DealError) -> HTTPException:
    return HTTPException(status_code=422, detail=exc.fields)


def _optional_int(raw: Any, field: str) -> int | None:
    if raw is None or raw == "":
        return None
    if isinstance(raw, bool) or not isinstance(raw, int):
        raise DealError({field: "Must be a whole number or null"})
    return raw


@router.get("")
def get_list() -> list[dict]:
    return [_serialize(row) for row in list_deals(get_engine())]


@router.get("/{deal_id}")
def get_one(deal_id: int) -> dict:
    try:
        return _serialize(get_deal(get_engine(), deal_id))
    except DealNotFound:
        raise _not_found() from None


@router.get("/{deal_id}/timeline")
def get_timeline(deal_id: int) -> list[dict]:
    try:
        return _serialize_timeline(deal_timeline(get_engine(), deal_id))
    except TimelineDealNotFound:
        raise _not_found() from None


@router.post("")
def post_one(body: DealCreate) -> dict:
    try:
        kwargs: dict[str, Any] = {
            "name": body.name,
            "organization_id": body.organization_id,
            "value": body.value,
        }
        if "main_contact_id" in body.model_fields_set:
            kwargs["main_contact_id"] = _optional_int(
                body.main_contact_id, "main_contact_id"
            )
        if "stage" in body.model_fields_set:
            kwargs["stage"] = body.stage
        if "probability" in body.model_fields_set:
            kwargs["probability"] = body.probability
        if "close_date" in body.model_fields_set:
            kwargs["close_date"] = body.close_date
        return _serialize(create_deal(get_engine(), **kwargs))
    except DealError as exc:
        raise _validation(exc) from None


@router.patch("/{deal_id}")
def patch_one(deal_id: int, body: DealUpdate) -> dict:
    kwargs: dict[str, Any] = {}
    try:
        if "name" in body.model_fields_set:
            kwargs["name"] = body.name
        if "organization_id" in body.model_fields_set:
            kwargs["organization_id"] = body.organization_id
        if "main_contact_id" in body.model_fields_set:
            kwargs["main_contact_id"] = _optional_int(
                body.main_contact_id, "main_contact_id"
            )
        if "stage" in body.model_fields_set:
            kwargs["stage"] = body.stage
        if "value" in body.model_fields_set:
            kwargs["value"] = body.value
        if "probability" in body.model_fields_set:
            kwargs["probability"] = body.probability
        if "close_date" in body.model_fields_set:
            kwargs["close_date"] = body.close_date
        return _serialize(update_deal(get_engine(), deal_id, **kwargs))
    except DealNotFound:
        raise _not_found() from None
    except DealError as exc:
        raise _validation(exc) from None


@router.post("/{deal_id}/move")
def post_move(deal_id: int, body: DealMove) -> dict:
    try:
        return _serialize(
            move_deal(
                get_engine(),
                deal_id,
                stage=body.stage,
                index=body.index,
            )
        )
    except DealNotFound:
        raise _not_found() from None
    except DealError as exc:
        raise _validation(exc) from None
    except LookupError:
        raise _not_found() from None


@router.get("/{deal_id}/delete-preview")
def get_delete_preview(deal_id: int) -> dict:
    try:
        return delete_preview(get_engine(), deal_id)
    except DealNotFound:
        raise _not_found() from None


@router.delete("/{deal_id}")
def delete_one(deal_id: int) -> dict:
    try:
        return delete_deal(get_engine(), deal_id)
    except DealNotFound:
        raise _not_found() from None
