"""Contact business rules: create, update, list, status filter, delete preview, delete."""

from __future__ import annotations

import re
from datetime import datetime, timezone

from sqlalchemy import func, select, update
from sqlalchemy.engine import Connection, Engine

from backend.schema import activities, contacts, deals, organizations

STATUSES = ("Lead", "Qualified", "Customer")
DEFAULT_STATUS = "Lead"

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class ContactError(Exception):
    """Field validation failure; ``fields`` maps field name to message."""

    def __init__(self, fields: dict[str, str]) -> None:
        self.fields = fields
        super().__init__(fields)


class ContactNotFound(Exception):
    pass


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _require_name(name: str | None) -> str:
    if name is None or not str(name).strip():
        raise ContactError({"name": "Name is required"})
    return str(name).strip()


def _normalize_optional(value: str | None) -> str | None:
    if value is None:
        return None
    trimmed = str(value).strip()
    return trimmed if trimmed else None


def _normalize_email(email: str | None) -> str | None:
    cleaned = _normalize_optional(email)
    if cleaned is None:
        return None
    if not _EMAIL_RE.match(cleaned):
        raise ContactError({"email": "Email must look like an email address"})
    return cleaned


def _require_status(status: str | None) -> str:
    if status is None or not str(status).strip():
        raise ContactError({"status": "Status is required"})
    clean = str(status).strip()
    if clean not in STATUSES:
        raise ContactError({"status": "Status must be Lead, Qualified, or Customer"})
    return clean


def _row_to_dict(row) -> dict:  # noqa: ANN001
    return dict(row._mapping)


def _get_or_raise(conn: Connection, contact_id: int) -> dict:
    row = conn.execute(select(contacts).where(contacts.c.id == contact_id)).first()
    if row is None:
        raise ContactNotFound()
    return _row_to_dict(row)


def _organization_exists(conn: Connection, organization_id: int) -> bool:
    return (
        conn.execute(
            select(func.count())
            .select_from(organizations)
            .where(organizations.c.id == organization_id)
        ).scalar_one()
        > 0
    )


def _normalize_organization_id(
    conn: Connection, organization_id: int | None
) -> int | None:
    if organization_id is None:
        return None
    if not isinstance(organization_id, int) or isinstance(organization_id, bool):
        raise ContactError({"organization_id": "Organization is invalid"})
    if not _organization_exists(conn, organization_id):
        raise ContactError({"organization_id": "Organization not found"})
    return organization_id


def create_contact(
    engine: Engine,
    *,
    name: str | None,
    email: str | None = None,
    phone: str | None = None,
    job_title: str | None = None,
    organization_id: int | None = None,
    status: str | None = None,
) -> dict:
    clean_name = _require_name(name)
    clean_email = _normalize_email(email)
    clean_phone = _normalize_optional(phone)
    clean_job_title = _normalize_optional(job_title)
    clean_status = DEFAULT_STATUS if status is None else _require_status(status)
    now = _now()
    with engine.begin() as conn:
        clean_org_id = _normalize_organization_id(conn, organization_id)
        result = conn.execute(
            contacts.insert().values(
                name=clean_name,
                email=clean_email,
                phone=clean_phone,
                job_title=clean_job_title,
                organization_id=clean_org_id,
                status=clean_status,
                created_at=now,
                updated_at=now,
            )
        )
        contact_id = int(result.inserted_primary_key[0])
        return get_contact(engine, contact_id, conn=conn)


def update_contact(
    engine: Engine,
    contact_id: int,
    *,
    name: str | None = None,
    email: str | None = ...,  # type: ignore[assignment]
    phone: str | None = ...,  # type: ignore[assignment]
    job_title: str | None = ...,  # type: ignore[assignment]
    organization_id: int | None = ...,  # type: ignore[assignment]
    status: str | None = None,
) -> dict:
    with engine.begin() as conn:
        _get_or_raise(conn, contact_id)
        values: dict = {"updated_at": _now()}
        if name is not None:
            values["name"] = _require_name(name)
        if email is not ...:
            values["email"] = _normalize_email(email)
        if phone is not ...:
            values["phone"] = _normalize_optional(phone)
        if job_title is not ...:
            values["job_title"] = _normalize_optional(job_title)
        if organization_id is not ...:
            values["organization_id"] = _normalize_organization_id(
                conn, organization_id
            )
        if status is not None:
            values["status"] = _require_status(status)
        conn.execute(
            contacts.update().where(contacts.c.id == contact_id).values(**values)
        )
        return get_contact(engine, contact_id, conn=conn)


def list_contacts(engine: Engine, *, status: str | None = None) -> list[dict]:
    if status is not None and status not in STATUSES:
        raise ContactError({"status": "Status must be Lead, Qualified, or Customer"})
    org_name = organizations.c.name.label("organization_name")
    query = (
        select(contacts, org_name)
        .select_from(
            contacts.outerjoin(
                organizations, contacts.c.organization_id == organizations.c.id
            )
        )
        .order_by(contacts.c.name)
    )
    if status is not None:
        query = query.where(contacts.c.status == status)
    with engine.connect() as conn:
        rows = conn.execute(query).all()
        return [_row_to_dict(row) for row in rows]


def get_contact(
    engine: Engine,
    contact_id: int,
    *,
    conn: Connection | None = None,
) -> dict:
    def _load(active: Connection) -> dict:
        row = active.execute(
            select(contacts, organizations.c.name.label("organization_name"))
            .select_from(
                contacts.outerjoin(
                    organizations, contacts.c.organization_id == organizations.c.id
                )
            )
            .where(contacts.c.id == contact_id)
        ).first()
        if row is None:
            raise ContactNotFound()
        item = _row_to_dict(row)
        contact_deals = [
            _row_to_dict(r)
            for r in active.execute(
                select(deals)
                .where(deals.c.main_contact_id == contact_id)
                .order_by(deals.c.name)
            ).all()
        ]
        item["deals"] = contact_deals
        return item

    if conn is not None:
        return _load(conn)
    with engine.connect() as connection:
        return _load(connection)


def delete_preview(engine: Engine, contact_id: int) -> dict:
    with engine.connect() as conn:
        _get_or_raise(conn, contact_id)
        deal_count = conn.execute(
            select(func.count())
            .select_from(deals)
            .where(deals.c.main_contact_id == contact_id)
        ).scalar_one()
        activity_count = conn.execute(
            select(func.count())
            .select_from(activities)
            .where(activities.c.contact_id == contact_id)
        ).scalar_one()
        return {
            "deal_count": int(deal_count),
            "activity_count": int(activity_count),
        }


def delete_contact(engine: Engine, contact_id: int) -> dict:
    """Clear main_contact_id on deals, delete contact activities, then delete contact."""
    with engine.begin() as conn:
        _get_or_raise(conn, contact_id)
        deal_count = conn.execute(
            select(func.count())
            .select_from(deals)
            .where(deals.c.main_contact_id == contact_id)
        ).scalar_one()
        activity_count = conn.execute(
            select(func.count())
            .select_from(activities)
            .where(activities.c.contact_id == contact_id)
        ).scalar_one()
        preview = {
            "deal_count": int(deal_count),
            "activity_count": int(activity_count),
        }
        conn.execute(
            update(deals)
            .where(deals.c.main_contact_id == contact_id)
            .values(main_contact_id=None, updated_at=_now())
        )
        conn.execute(activities.delete().where(activities.c.contact_id == contact_id))
        conn.execute(contacts.delete().where(contacts.c.id == contact_id))
        return preview
