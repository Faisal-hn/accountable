"""Pydantic request bodies for thin write routes.

Field types stay ``Any`` so business modules keep the field-level error messages
the frontend and Proof tests expect. Routes use ``model_fields_set`` for PATCH
and optional keys.
"""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel, ConfigDict


class _Body(BaseModel):
    model_config = ConfigDict(extra="ignore")


class OrganizationCreate(_Body):
    name: Any = None
    website: Any = None
    industry: Any = None
    notes: Any = None


class OrganizationUpdate(_Body):
    name: Any = None
    website: Any = None
    industry: Any = None
    notes: Any = None


class ContactCreate(_Body):
    name: Any = None
    email: Any = None
    phone: Any = None
    job_title: Any = None
    organization_id: Any = None
    status: Any = None


class ContactUpdate(_Body):
    name: Any = None
    email: Any = None
    phone: Any = None
    job_title: Any = None
    organization_id: Any = None
    status: Any = None


class DealCreate(_Body):
    name: Any = None
    organization_id: Any = None
    main_contact_id: Any = None
    stage: Any = None
    value: Any = None
    probability: Any = None
    close_date: Any = None


class DealUpdate(_Body):
    name: Any = None
    organization_id: Any = None
    main_contact_id: Any = None
    stage: Any = None
    value: Any = None
    probability: Any = None
    close_date: Any = None


class DealMove(_Body):
    stage: Any = None
    index: Any = None


class ActivityCreate(_Body):
    type: Any = None
    description: Any = None
    occurred_at: Any = None
    follow_up_date: Any = None
    follow_up_done: Any = None
    contact_id: Any = None
    deal_id: Any = None


class ActivityUpdate(_Body):
    type: Any = None
    description: Any = None
    occurred_at: Any = None
    follow_up_date: Any = None
    follow_up_done: Any = None
    contact_id: Any = None
    deal_id: Any = None
