"""Thin deal HTTP routes, including POST /deals/{id}/move."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, HTTPException, Request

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
async def post_one(request: Request) -> dict:
    raw = await request.json()
    if not isinstance(raw, dict):
        raise HTTPException(status_code=422, detail={"body": "Expected a JSON object"})
    try:
        kwargs: dict[str, Any] = {
            "name": raw.get("name"),
            "organization_id": raw.get("organization_id"),
            "value": raw.get("value"),
        }
        if "main_contact_id" in raw:
            kwargs["main_contact_id"] = _optional_int(
                raw.get("main_contact_id"), "main_contact_id"
            )
        if "stage" in raw:
            kwargs["stage"] = raw.get("stage")
        if "probability" in raw:
            kwargs["probability"] = raw.get("probability")
        if "close_date" in raw:
            kwargs["close_date"] = raw.get("close_date")
        return _serialize(create_deal(get_engine(), **kwargs))
    except DealError as exc:
        raise _validation(exc) from None


@router.patch("/{deal_id}")
async def patch_one(deal_id: int, request: Request) -> dict:
    raw = await request.json()
    if not isinstance(raw, dict):
        raise HTTPException(status_code=422, detail={"body": "Expected a JSON object"})
    kwargs: dict[str, Any] = {}
    try:
        if "name" in raw:
            kwargs["name"] = raw["name"]
        if "organization_id" in raw:
            kwargs["organization_id"] = raw["organization_id"]
        if "main_contact_id" in raw:
            kwargs["main_contact_id"] = _optional_int(
                raw.get("main_contact_id"), "main_contact_id"
            )
        if "stage" in raw:
            kwargs["stage"] = raw["stage"]
        if "value" in raw:
            kwargs["value"] = raw["value"]
        if "probability" in raw:
            kwargs["probability"] = raw["probability"]
        if "close_date" in raw:
            kwargs["close_date"] = raw["close_date"]
        return _serialize(update_deal(get_engine(), deal_id, **kwargs))
    except DealNotFound:
        raise _not_found() from None
    except DealError as exc:
        raise _validation(exc) from None


@router.post("/{deal_id}/move")
async def post_move(deal_id: int, request: Request) -> dict:
    raw = await request.json()
    if not isinstance(raw, dict):
        raise HTTPException(status_code=422, detail={"body": "Expected a JSON object"})
    try:
        return _serialize(
            move_deal(
                get_engine(),
                deal_id,
                stage=raw.get("stage"),
                index=raw.get("index"),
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
