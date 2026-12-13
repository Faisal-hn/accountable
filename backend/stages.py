"""Deal stages, usual probabilities, expected revenue, and change_stage."""

from __future__ import annotations

from datetime import date, datetime, timezone

from sqlalchemy import select
from sqlalchemy.engine import Connection

from backend.clock import today
from backend.schema import contacts, deals, stage_changes

STAGES: list[str] = [
    "New",
    "Qualified",
    "Proposal",
    "Negotiation",
    "Won",
    "Lost",
]

USUAL_PROBABILITY: dict[str, int] = {
    "New": 10,
    "Qualified": 30,
    "Proposal": 50,
    "Negotiation": 70,
    "Won": 100,
    "Lost": 0,
}

OPEN_STAGES: list[str] = ["New", "Qualified", "Proposal", "Negotiation"]

CLOSED_STAGES: list[str] = ["Won", "Lost"]


def usual_probability(stage: str) -> int:
    return USUAL_PROBABILITY[stage]


def expected_revenue(value: int, probability: int) -> int:
    """Whole-dollar expected revenue: half-up integer, no Python round()."""
    return (value * probability + 50) // 100


def days_late(close_date: date | None, as_of: date, stage: str) -> int | None:
    """Days past close for an open deal; None when not late."""
    if stage not in OPEN_STAGES or close_date is None:
        return None
    if close_date >= as_of:
        return None
    return (as_of - close_date).days


def probability_set_by_hand(stage: str, probability: int) -> bool:
    if stage not in OPEN_STAGES:
        return False
    return probability != USUAL_PROBABILITY[stage]


def apply_closed_stage_rules(
    conn: Connection,
    *,
    stage: str,
    main_contact_id: int | None,
) -> dict:
    """Won/Lost probability, close date (today), and optional Customer promotion.

    Used by ``change_stage`` and by ``create_deal`` when a deal starts closed.
    Creating a deal must not write a ``stage_changes`` row; callers decide that.
    """
    if stage not in ("Won", "Lost"):
        raise ValueError(f"apply_closed_stage_rules expects Won or Lost, got {stage}")

    now = datetime.now(timezone.utc)
    as_of = today()
    contact_became_customer = False
    contact_name: str | None = None
    probability = USUAL_PROBABILITY[stage]
    marked = "won" if stage == "Won" else "lost"

    if main_contact_id is not None:
        contact_row = conn.execute(
            select(contacts).where(contacts.c.id == main_contact_id)
        ).first()
        if contact_row is not None:
            contact = dict(contact_row._mapping)
            contact_name = contact["name"]
            if stage == "Won" and contact["status"] != "Customer":
                conn.execute(
                    contacts.update()
                    .where(contacts.c.id == main_contact_id)
                    .values(status="Customer", updated_at=now)
                )
                contact_became_customer = True

    return {
        "probability": probability,
        "close_date": as_of,
        "marked": marked,
        "contact_became_customer": contact_became_customer,
        "contact_name": contact_name,
    }


def change_stage(
    conn: Connection,
    deal_id: int,
    new_stage: str,
    probability_override: int | None = None,
) -> dict:
    """Apply a real stage change: write stage_changes and win/loss/reopen rules.

    Caller must not invoke this for same-stage moves. Creating a deal does not
    call this. For open stages, ``probability_override`` is the edit-form value;
    board and deal-page moves pass None so the usual probability is stored.
    """
    row = conn.execute(select(deals).where(deals.c.id == deal_id)).first()
    if row is None:
        raise LookupError("Deal not found")
    deal = dict(row._mapping)
    old_stage = deal["stage"]
    if old_stage == new_stage:
        raise ValueError("change_stage requires a different stage")
    if new_stage not in USUAL_PROBABILITY:
        raise ValueError(f"Unknown stage: {new_stage}")

    now = datetime.now(timezone.utc)
    contact_became_customer = False
    contact_name: str | None = None
    marked: str | None = None
    close_date = deal["close_date"]

    if new_stage in ("Won", "Lost"):
        closed = apply_closed_stage_rules(
            conn,
            stage=new_stage,
            main_contact_id=deal["main_contact_id"],
        )
        probability = closed["probability"]
        close_date = closed["close_date"]
        marked = closed["marked"]
        contact_became_customer = closed["contact_became_customer"]
        contact_name = closed["contact_name"]
    else:
        # Open stage: override from edit form, else usual. Reopen keeps close_date.
        if probability_override is not None:
            probability = probability_override
        else:
            probability = USUAL_PROBABILITY[new_stage]

    conn.execute(
        stage_changes.insert().values(
            deal_id=deal_id,
            from_stage=old_stage,
            to_stage=new_stage,
            changed_at=now,
        )
    )
    conn.execute(
        deals.update()
        .where(deals.c.id == deal_id)
        .values(
            stage=new_stage,
            probability=probability,
            close_date=close_date,
            updated_at=now,
        )
    )
    return {
        "marked": marked,
        "close_date": close_date,
        "contact_became_customer": contact_became_customer,
        "contact_name": contact_name,
    }
