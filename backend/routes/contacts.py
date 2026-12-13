"""Thin contact HTTP routes."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, HTTPException, Query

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
from backend.payloads import ContactCreate, ContactUpdate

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
def post_one(body: ContactCreate) -> dict:
    try:
        organization_id = None
        if "organization_id" in body.model_fields_set:
            organization_id = _optional_int(body.organization_id, "organization_id")
        kwargs: dict[str, Any] = {
            "name": body.name,
            "email": body.email,
            "phone": body.phone,
            "job_title": body.job_title,
            "organization_id": organization_id,
        }
        if "status" in body.model_fields_set:
            kwargs["status"] = body.status
        return _serialize(create_contact(get_engine(), **kwargs))
    except ContactError as exc:
        raise _validation(exc) from None


@router.patch("/{contact_id}")
def patch_one(contact_id: int, body: ContactUpdate) -> dict:
    kwargs: dict[str, Any] = {}
    if "name" in body.model_fields_set:
        kwargs["name"] = body.name
    if "email" in body.model_fields_set:
        kwargs["email"] = body.email
    if "phone" in body.model_fields_set:
        kwargs["phone"] = body.phone
    if "job_title" in body.model_fields_set:
        kwargs["job_title"] = body.job_title
    if "organization_id" in body.model_fields_set:
        try:
            kwargs["organization_id"] = _optional_int(
                body.organization_id, "organization_id"
            )
        except ContactError as exc:
            raise _validation(exc) from None
    if "status" in body.model_fields_set:
        kwargs["status"] = body.status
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
