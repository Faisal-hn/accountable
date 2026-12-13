"""Thin organization HTTP routes."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, HTTPException, Request

from backend.db import get_engine
from backend.organizations import (
    OrganizationError,
    OrganizationNotFound,
    create_organization,
    delete_organization,
    delete_preview,
    get_organization,
    list_organizations,
    update_organization,
)

router = APIRouter(prefix="/organizations", tags=["organizations"])


def _serialize_dt(value: Any) -> Any:
    if hasattr(value, "isoformat"):
        return value.isoformat()
    return value


def _serialize(row: dict) -> dict:
    out: dict = {}
    for key, value in row.items():
        if key in {"contacts", "deals"} and isinstance(value, list):
            out[key] = [_serialize(item) for item in value]
        else:
            out[key] = _serialize_dt(value)
    return out


def _not_found() -> HTTPException:
    return HTTPException(status_code=404, detail="Organization not found")


def _validation(exc: OrganizationError) -> HTTPException:
    return HTTPException(status_code=422, detail=exc.fields)


@router.get("")
def get_list() -> list[dict]:
    return [_serialize(row) for row in list_organizations(get_engine())]


@router.get("/{organization_id}")
def get_one(organization_id: int) -> dict:
    try:
        return _serialize(get_organization(get_engine(), organization_id))
    except OrganizationNotFound:
        raise _not_found() from None


@router.post("")
async def post_one(request: Request) -> dict:
    raw = await request.json()
    if not isinstance(raw, dict):
        raise HTTPException(status_code=422, detail={"body": "Expected a JSON object"})
    try:
        return _serialize(
            create_organization(
                get_engine(),
                name=raw.get("name"),
                website=raw.get("website"),
                industry=raw.get("industry"),
                notes=raw.get("notes"),
            )
        )
    except OrganizationError as exc:
        raise _validation(exc) from None


@router.patch("/{organization_id}")
async def patch_one(organization_id: int, request: Request) -> dict:
    raw = await request.json()
    if not isinstance(raw, dict):
        raise HTTPException(status_code=422, detail={"body": "Expected a JSON object"})
    kwargs: dict[str, Any] = {}
    if "name" in raw:
        kwargs["name"] = raw["name"]
    if "website" in raw:
        kwargs["website"] = raw["website"]
    if "industry" in raw:
        kwargs["industry"] = raw["industry"]
    if "notes" in raw:
        kwargs["notes"] = raw["notes"]
    try:
        return _serialize(update_organization(get_engine(), organization_id, **kwargs))
    except OrganizationNotFound:
        raise _not_found() from None
    except OrganizationError as exc:
        raise _validation(exc) from None


@router.get("/{organization_id}/delete-preview")
def get_delete_preview(organization_id: int) -> dict:
    try:
        return delete_preview(get_engine(), organization_id)
    except OrganizationNotFound:
        raise _not_found() from None


@router.delete("/{organization_id}")
def delete_one(organization_id: int) -> dict:
    try:
        return delete_organization(get_engine(), organization_id)
    except OrganizationNotFound:
        raise _not_found() from None
