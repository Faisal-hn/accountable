"""Thin organization HTTP routes."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, HTTPException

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
from backend.payloads import OrganizationCreate, OrganizationUpdate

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
def post_one(body: OrganizationCreate) -> dict:
    try:
        return _serialize(
            create_organization(
                get_engine(),
                name=body.name,
                website=body.website,
                industry=body.industry,
                notes=body.notes,
            )
        )
    except OrganizationError as exc:
        raise _validation(exc) from None


@router.patch("/{organization_id}")
def patch_one(organization_id: int, body: OrganizationUpdate) -> dict:
    kwargs: dict[str, Any] = {}
    if "name" in body.model_fields_set:
        kwargs["name"] = body.name
    if "website" in body.model_fields_set:
        kwargs["website"] = body.website
    if "industry" in body.model_fields_set:
        kwargs["industry"] = body.industry
    if "notes" in body.model_fields_set:
        kwargs["notes"] = body.notes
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
