"""Thin contact HTTP routes."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, HTTPException, Query, Request

from backend.activities import ContactNotFound as TimelineContactNotFound
from backend.activities import contact_timeline
from backend.contacts import (
    ContactError,
    ContactNotFound,
    create_contact,
    delete_contact,
    delete_preview,
    get_contact,
    list_contacts,
    update_contact,
)
from backend.db import get_engine

router = APIRouter(prefix="/contacts", tags=["contacts"])


def _serialize_dt(value: Any) -> Any:
    if hasattr(value, "isoformat"):
        return value.isoformat()
    return value


def _serialize(row: dict) -> dict:
    out: dict = {}
    for key, value in row.items():
        if key == "deals" and isinstance(value, list):
            out[key] = [_serialize(item) for item in value]
        else:
            out[key] = _serialize_dt(value)
    return out


def _serialize_timeline(entries: list[dict]) -> list[dict]:
    return [{key: _serialize_dt(value) for key, value in entry.items()} for entry in entries]


def _not_found() -> HTTPException:
    return HTTPException(status_code=404, detail="Contact not found")


def _validation(exc: ContactError) -> HTTPException:
    return HTTPException(status_code=422, detail=exc.fields)


def _optional_int(raw: Any, field: str) -> int | None:
    if raw is None or raw == "":
        return None
    if isinstance(raw, bool) or not isinstance(raw, int):
        raise ContactError({field: "Must be a whole number or null"})
    return raw


@router.get("")
def get_list(status: str | None = Query(default=None)) -> list[dict]:
    try:
        return [_serialize(row) for row in list_contacts(get_engine(), status=status)]
    except ContactError as exc:
        raise _validation(exc) from None


@router.get("/{contact_id}")
def get_one(contact_id: int) -> dict:
    try:
        return _serialize(get_contact(get_engine(), contact_id))
    except ContactNotFound:
        raise _not_found() from None


@router.get("/{contact_id}/timeline")
def get_timeline(contact_id: int) -> list[dict]:
    try:
        return _serialize_timeline(contact_timeline(get_engine(), contact_id))
    except TimelineContactNotFound:
        raise _not_found() from None


@router.post("")
async def post_one(request: Request) -> dict:
    raw = await request.json()
    if not isinstance(raw, dict):
        raise HTTPException(status_code=422, detail={"body": "Expected a JSON object"})
    try:
        organization_id = None
        if "organization_id" in raw:
            organization_id = _optional_int(raw.get("organization_id"), "organization_id")
        kwargs: dict[str, Any] = {
            "name": raw.get("name"),
            "email": raw.get("email"),
            "phone": raw.get("phone"),
            "job_title": raw.get("job_title"),
            "organization_id": organization_id,
        }
        if "status" in raw:
            kwargs["status"] = raw.get("status")
        return _serialize(create_contact(get_engine(), **kwargs))
    except ContactError as exc:
        raise _validation(exc) from None


@router.patch("/{contact_id}")
async def patch_one(contact_id: int, request: Request) -> dict:
    raw = await request.json()
    if not isinstance(raw, dict):
        raise HTTPException(status_code=422, detail={"body": "Expected a JSON object"})
    kwargs: dict[str, Any] = {}
    if "name" in raw:
        kwargs["name"] = raw["name"]
    if "email" in raw:
        kwargs["email"] = raw["email"]
    if "phone" in raw:
        kwargs["phone"] = raw["phone"]
    if "job_title" in raw:
        kwargs["job_title"] = raw["job_title"]
    if "organization_id" in raw:
        try:
            kwargs["organization_id"] = _optional_int(
                raw.get("organization_id"), "organization_id"
            )
        except ContactError as exc:
            raise _validation(exc) from None
    if "status" in raw:
        kwargs["status"] = raw["status"]
    try:
        return _serialize(update_contact(get_engine(), contact_id, **kwargs))
    except ContactNotFound:
        raise _not_found() from None
    except ContactError as exc:
        raise _validation(exc) from None


@router.get("/{contact_id}/delete-preview")
def get_delete_preview(contact_id: int) -> dict:
    try:
        return delete_preview(get_engine(), contact_id)
    except ContactNotFound:
        raise _not_found() from None


@router.delete("/{contact_id}")
def delete_one(contact_id: int) -> dict:
    try:
        return delete_contact(get_engine(), contact_id)
    except ContactNotFound:
        raise _not_found() from None
