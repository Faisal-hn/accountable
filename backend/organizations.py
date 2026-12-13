"""Organization business rules: create, update, list counts, delete preview, delete."""

from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import func, select, update
from sqlalchemy.engine import Connection, Engine

from backend.schema import contacts, deals, organizations
from backend.stages import OPEN_STAGES


class OrganizationError(Exception):
    """Field validation failure; ``fields`` maps field name to message."""

    def __init__(self, fields: dict[str, str]) -> None:
        self.fields = fields
        super().__init__(fields)


class OrganizationNotFound(Exception):
    pass


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _normalize_website(website: str | None) -> str | None:
    if website is None:
        return None
    trimmed = website.strip()
    if not trimmed:
        return None
    lower = trimmed.lower()
    if lower.startswith("http://") or lower.startswith("https://"):
        return trimmed
    return f"https://{trimmed}"


def _require_name(name: str | None) -> str:
    if name is None or not str(name).strip():
        raise OrganizationError({"name": "Name is required"})
    return str(name).strip()


def _row_to_dict(row) -> dict:  # noqa: ANN001
    return dict(row._mapping)


def _get_or_raise(conn: Connection, organization_id: int) -> dict:
    row = conn.execute(
        select(organizations).where(organizations.c.id == organization_id)
    ).first()
    if row is None:
        raise OrganizationNotFound()
    return _row_to_dict(row)


def create_organization(
    engine: Engine,
    *,
    name: str | None,
    website: str | None = None,
    industry: str | None = None,
    notes: str | None = None,
) -> dict:
    clean_name = _require_name(name)
    clean_website = _normalize_website(website)
    now = _now()
    with engine.begin() as conn:
        result = conn.execute(
            organizations.insert().values(
                name=clean_name,
                website=clean_website,
                industry=(industry.strip() if industry and industry.strip() else None),
                notes=(notes.strip() if notes and notes.strip() else None),
                created_at=now,
                updated_at=now,
            )
        )
        org_id = int(result.inserted_primary_key[0])
        return _get_or_raise(conn, org_id)


def update_organization(
    engine: Engine,
    organization_id: int,
    *,
    name: str | None = None,
    website: str | None = ...,  # type: ignore[assignment]
    industry: str | None = ...,  # type: ignore[assignment]
    notes: str | None = ...,  # type: ignore[assignment]
) -> dict:
    with engine.begin() as conn:
        _get_or_raise(conn, organization_id)
        values: dict = {"updated_at": _now()}
        if name is not None:
            values["name"] = _require_name(name)
        if website is not ...:
            values["website"] = _normalize_website(website)
        if industry is not ...:
            values["industry"] = (
                industry.strip() if industry and str(industry).strip() else None
            )
        if notes is not ...:
            values["notes"] = notes.strip() if notes and str(notes).strip() else None
        conn.execute(
            organizations.update()
            .where(organizations.c.id == organization_id)
            .values(**values)
        )
        return _get_or_raise(conn, organization_id)


def list_organizations(engine: Engine) -> list[dict]:
    contact_count = (
        select(func.count())
        .where(contacts.c.organization_id == organizations.c.id)
        .correlate(organizations)
        .scalar_subquery()
        .label("contact_count")
    )
    open_deal_count = (
        select(func.count())
        .where(deals.c.organization_id == organizations.c.id)
        .where(deals.c.stage.in_(OPEN_STAGES))
        .correlate(organizations)
        .scalar_subquery()
        .label("open_deal_count")
    )
    open_value = (
        select(func.coalesce(func.sum(deals.c.value), 0))
        .where(deals.c.organization_id == organizations.c.id)
        .where(deals.c.stage.in_(OPEN_STAGES))
        .correlate(organizations)
        .scalar_subquery()
        .label("open_value")
    )
    with engine.connect() as conn:
        rows = conn.execute(
            select(
                organizations,
                contact_count,
                open_deal_count,
                open_value,
            ).order_by(organizations.c.name)
        ).all()
        result: list[dict] = []
        for row in rows:
            item = _row_to_dict(row)
            item["contact_count"] = int(item["contact_count"])
            item["open_deal_count"] = int(item["open_deal_count"])
            item["open_value"] = int(item["open_value"])
            result.append(item)
        return result


def get_organization(engine: Engine, organization_id: int) -> dict:
    with engine.connect() as conn:
        org = _get_or_raise(conn, organization_id)
        org_contacts = [
            _row_to_dict(r)
            for r in conn.execute(
                select(contacts)
                .where(contacts.c.organization_id == organization_id)
                .order_by(contacts.c.name)
            ).all()
        ]
        org_deals = [
            _row_to_dict(r)
            for r in conn.execute(
                select(deals)
                .where(deals.c.organization_id == organization_id)
                .order_by(deals.c.name)
            ).all()
        ]
        open_pipeline_value = sum(
            d["value"] for d in org_deals if d["stage"] in OPEN_STAGES
        )
        value_won = sum(d["value"] for d in org_deals if d["stage"] == "Won")
        org["contacts"] = org_contacts
        org["deals"] = org_deals
        org["open_pipeline_value"] = open_pipeline_value
        org["value_won"] = value_won
        return org


def delete_preview(engine: Engine, organization_id: int) -> dict:
    with engine.connect() as conn:
        _get_or_raise(conn, organization_id)
        contact_count = conn.execute(
            select(func.count())
            .select_from(contacts)
            .where(contacts.c.organization_id == organization_id)
        ).scalar_one()
        deal_count = conn.execute(
            select(func.count())
            .select_from(deals)
            .where(deals.c.organization_id == organization_id)
        ).scalar_one()
        return {
            "contact_count": int(contact_count),
            "deal_count": int(deal_count),
        }


def delete_organization(engine: Engine, organization_id: int) -> dict:
    """Clear org links on contacts and deals, keep activities, then delete the org."""
    with engine.begin() as conn:
        _get_or_raise(conn, organization_id)
        contact_count = conn.execute(
            select(func.count())
            .select_from(contacts)
            .where(contacts.c.organization_id == organization_id)
        ).scalar_one()
        deal_count = conn.execute(
            select(func.count())
            .select_from(deals)
            .where(deals.c.organization_id == organization_id)
        ).scalar_one()
        preview = {
            "contact_count": int(contact_count),
            "deal_count": int(deal_count),
        }
        conn.execute(
            update(contacts)
            .where(contacts.c.organization_id == organization_id)
            .values(organization_id=None, updated_at=_now())
        )
        conn.execute(
            update(deals)
            .where(deals.c.organization_id == organization_id)
            .values(organization_id=None, updated_at=_now())
        )
        conn.execute(
            organizations.delete().where(organizations.c.id == organization_id)
        )
        return preview
