"""SQLAlchemy Core tables for Accountable."""

from __future__ import annotations

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Column,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    MetaData,
    String,
    Table,
    Text,
)

metadata = MetaData()

organizations = Table(
    "organizations",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("name", String, nullable=False),
    Column("website", String, nullable=True),
    Column("industry", String, nullable=True),
    Column("notes", Text, nullable=True),
    Column("created_at", DateTime, nullable=False),
    Column("updated_at", DateTime, nullable=False),
)

contacts = Table(
    "contacts",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("name", String, nullable=False),
    Column("email", String, nullable=True),
    Column("phone", String, nullable=True),
    Column("job_title", String, nullable=True),
    Column("organization_id", Integer, ForeignKey("organizations.id"), nullable=True),
    Column("status", String, nullable=False),
    Column("created_at", DateTime, nullable=False),
    Column("updated_at", DateTime, nullable=False),
)

deals = Table(
    "deals",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("name", String, nullable=False),
    Column("organization_id", Integer, ForeignKey("organizations.id"), nullable=True),
    Column("main_contact_id", Integer, ForeignKey("contacts.id"), nullable=True),
    Column("stage", String, nullable=False),
    Column("value", Integer, nullable=False),
    Column("probability", Integer, nullable=False),
    Column("close_date", Date, nullable=True),
    Column("position", Integer, nullable=False),
    Column("created_at", DateTime, nullable=False),
    Column("updated_at", DateTime, nullable=False),
)

activities = Table(
    "activities",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("type", String, nullable=False),
    Column("description", String, nullable=False),
    Column("occurred_at", DateTime, nullable=False),
    Column("follow_up_date", Date, nullable=True),
    Column("follow_up_done", Boolean, nullable=False, default=False),
    Column("contact_id", Integer, ForeignKey("contacts.id"), nullable=True),
    Column("deal_id", Integer, ForeignKey("deals.id"), nullable=True),
    Column("created_at", DateTime, nullable=False),
    Column("updated_at", DateTime, nullable=False),
    CheckConstraint(
        "(contact_id IS NOT NULL AND deal_id IS NULL) OR "
        "(contact_id IS NULL AND deal_id IS NOT NULL)",
        name="ck_activities_exactly_one_parent",
    ),
)

stage_changes = Table(
    "stage_changes",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("deal_id", Integer, ForeignKey("deals.id"), nullable=False),
    Column("from_stage", String, nullable=False),
    Column("to_stage", String, nullable=False),
    Column("changed_at", DateTime, nullable=False),
)

Index("ix_contacts_organization_id", contacts.c.organization_id)
Index("ix_deals_organization_id", deals.c.organization_id)
Index("ix_deals_main_contact_id", deals.c.main_contact_id)
Index("ix_activities_contact_id", activities.c.contact_id)
Index("ix_activities_deal_id", activities.c.deal_id)
Index("ix_activities_follow_up_date", activities.c.follow_up_date)
Index("ix_stage_changes_deal_id", stage_changes.c.deal_id)


def create_tables(engine) -> None:  # noqa: ANN001
    metadata.create_all(engine)
