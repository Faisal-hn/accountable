"""Sample data for Accountable. `python -m backend.seed` is what `npm run seed` runs."""

from __future__ import annotations

import random
import sys
from datetime import date, datetime, time, timedelta, timezone
from typing import Any

from sqlalchemy import delete, func, select
from sqlalchemy.engine import Connection, Engine
from sqlalchemy.exc import OperationalError

from backend.clock import today
from backend.db import get_engine, reset_engine, resolve_db_path
from backend.schema import (
    activities,
    contacts,
    create_tables,
    deals,
    organizations,
    stage_changes,
)
from backend.stages import STAGES, USUAL_PROBABILITY

ORG_COUNT = 12
CONTACT_COUNT = 28
DEAL_COUNT = 32
ACTIVITY_COUNT = 80

STAGE_COUNTS = {
    "New": 5,
    "Qualified": 4,
    "Proposal": 4,
    "Negotiation": 3,
    "Won": 12,
    "Lost": 4,
}

ORG_NAMES = [
    "Northwind Logistics",
    "Cedar Peak Analytics",
    "Harborline Manufacturing",
    "Brightfield Labs",
    "Summit Creek Systems",
    "Lumen Arc Consulting",
    "Riverstone Foods",
    "Oak & Wire Studio",
    "Parcel & Grove",
    "Kinetic Harbor Co",
    "Blue Lantern Media",
    "Copperfield Tools",
    "Westmere Sensors",
    "Pinecourt Retail",
]

INDUSTRIES = [
    "Logistics",
    "Analytics",
    "Manufacturing",
    "Biotechnology",
    "Software",
    "Consulting",
    "Food & Beverage",
    "Design",
    "Retail",
    "Industrial",
    "Media",
    "Hardware",
]

FIRST_NAMES = [
    "Priya",
    "Marcus",
    "Elena",
    "Jonah",
    "Aisha",
    "Theo",
    "Nora",
    "Caleb",
    "Mei",
    "Andre",
    "Sofia",
    "Owen",
    "Leila",
    "Diego",
    "Hannah",
    "Kai",
    "Ruth",
    "Samir",
    "Irene",
    "Felix",
    "Amara",
    "Noah",
    "Vera",
    "Jules",
    "Tessa",
    "Omar",
    "Clara",
    "Ben",
    "Yara",
    "Hugo",
]

LAST_NAMES = [
    "Shah",
    "Nguyen",
    "Park",
    "Okoye",
    "Brennan",
    "Sato",
    "Almeida",
    "Cho",
    "Vargas",
    "Keller",
    "Ibrahim",
    "Frost",
    "Duarte",
    "Singh",
    "Moreau",
    "Hale",
    "Costa",
    "Lind",
    "Reyes",
    "Quinn",
]

JOB_TITLES = [
    "Founder",
    "VP Operations",
    "Head of Sales",
    "Procurement Lead",
    "CTO",
    "Account Manager",
    "Plant Manager",
    "Marketing Director",
    "Controller",
    "Product Lead",
]

DEAL_NAMES = [
    "Kiln monitoring",
    "Fleet routing rollout",
    "Quarterly analytics retain",
    "Warehouse sensor pack",
    "CRM onboarding",
    "Plant downtime audit",
    "Content ops retainer",
    "Inventory sync pilot",
    "Board reporting suite",
    "Cold-chain checklist",
    "Support desk playbook",
    "Lead scoring model",
    "Shop floor tablets",
    "Brand site refresh",
    "Vendor scorecard",
    "Demand forecast pack",
    "Safety training series",
    "API integration sprint",
    "Field service kit",
    "Customer portal",
    "Pricing workshop",
    "Data room cleanup",
    "Ops dashboard",
    "Packaging redesign",
    "SLA review",
    "Pipeline coaching",
    "Compliance binder",
    "Outbound sequence",
    "Renewal playbook",
    "Pilot expansion",
    "Discovery workshop",
    "Implementation block",
]

ACTIVITY_TYPES = ["Note", "Call", "Email"]

NOTE_LINES = [
    "Shared the one-pager and next steps.",
    "Confirmed budget range for the quarter.",
    "Left a voicemail about the kickoff.",
    "Sent the revised proposal PDF.",
    "Booked a walkthrough of the plant floor.",
    "Followed up on the signed order.",
    "Captured requirements from ops.",
    "Introduced the implementation lead.",
    "Reviewed pricing with finance.",
    "Scheduled a technical Q&A.",
]

STAGE_CHAIN: dict[str, list[tuple[str, str]]] = {
    "New": [],
    "Qualified": [("New", "Qualified")],
    "Proposal": [("New", "Qualified"), ("Qualified", "Proposal")],
    "Negotiation": [
        ("New", "Qualified"),
        ("Qualified", "Proposal"),
        ("Proposal", "Negotiation"),
    ],
    "Won": [
        ("New", "Qualified"),
        ("Qualified", "Proposal"),
        ("Proposal", "Negotiation"),
        ("Negotiation", "Won"),
    ],
    "Lost": [
        ("New", "Qualified"),
        ("Qualified", "Proposal"),
        ("Proposal", "Lost"),
    ],
}


def _utc(day: date, hour: int = 12, minute: int = 0) -> datetime:
    return datetime.combine(day, time(hour, minute), tzinfo=timezone.utc)


def _seed_key(as_of: date) -> int:
    return int(as_of.strftime("%Y%m%d"))


def _wipe(conn: Connection) -> None:
    conn.execute(delete(stage_changes))
    conn.execute(delete(activities))
    conn.execute(delete(deals))
    conn.execute(delete(contacts))
    conn.execute(delete(organizations))


def _is_locked(exc: BaseException) -> bool:
    text = str(exc).lower()
    return "locked" in text or "database is locked" in text


def organizations_empty(conn: Connection) -> bool:
    count = conn.execute(select(func.count()).select_from(organizations)).scalar_one()
    return int(count) == 0


def insert_sample_data(conn: Connection, as_of: date | None = None) -> None:
    """Wipe the five tables and insert the fixed-shape sample set."""
    as_of = as_of or today()
    rng = random.Random(_seed_key(as_of))

    _wipe(conn)

    org_names = ORG_NAMES[:ORG_COUNT]
    org_rows: list[dict[str, Any]] = []
    for i, name in enumerate(org_names):
        created = _utc(as_of - timedelta(days=120 + i), 9, 10 + i)
        org_rows.append(
            {
                "name": name,
                "website": f"https://{name.lower().replace(' ', '').replace('&', '')}.example",
                "industry": INDUSTRIES[i % len(INDUSTRIES)],
                "notes": f"Sample notes for {name}." if i % 3 == 0 else None,
                "created_at": created,
                "updated_at": created,
            }
        )
    conn.execute(organizations.insert(), org_rows)
    org_ids = list(
        conn.execute(select(organizations.c.id).order_by(organizations.c.id)).scalars()
    )

    # Contacts: every status; at least 3 with no organization; enough Customers for wins.
    statuses: list[str] = (
        ["Customer"] * 12
        + ["Lead"] * 9
        + ["Qualified"] * 7
    )
    assert len(statuses) == CONTACT_COUNT
    rng.shuffle(statuses)

    no_org_slots = {0, 1, 2}  # first three after shuffle of assignment indices
    contact_rows: list[dict[str, Any]] = []
    used_names: set[str] = set()
    for i in range(CONTACT_COUNT):
        while True:
            full = f"{rng.choice(FIRST_NAMES)} {rng.choice(LAST_NAMES)}"
            if full not in used_names:
                used_names.add(full)
                break
        org_id = None if i in no_org_slots else org_ids[i % len(org_ids)]
        created = _utc(as_of - timedelta(days=100 - i), 10, (i * 3) % 60)
        slug = full.lower().replace(" ", ".")
        contact_rows.append(
            {
                "name": full,
                "email": f"{slug}@example.com",
                "phone": f"+1-555-01{i:02d}" if i % 4 != 0 else None,
                "job_title": JOB_TITLES[i % len(JOB_TITLES)],
                "organization_id": org_id,
                "status": statuses[i],
                "created_at": created,
                "updated_at": created,
            }
        )
    conn.execute(contacts.insert(), contact_rows)
    contact_ids = list(
        conn.execute(select(contacts.c.id).order_by(contacts.c.id)).scalars()
    )
    contact_status = {
        row.id: row.status
        for row in conn.execute(select(contacts.c.id, contacts.c.status)).all()
    }
    customers = [cid for cid, st in contact_status.items() if st == "Customer"]
    non_customers = [cid for cid, st in contact_status.items() if st != "Customer"]

    # Deal stage list in fixed counts
    stage_list: list[str] = []
    for stage, count in STAGE_COUNTS.items():
        stage_list.extend([stage] * count)
    assert len(stage_list) == DEAL_COUNT

    deal_name_pool = DEAL_NAMES[:DEAL_COUNT]
    rng.shuffle(deal_name_pool)

    # Won close months: cover >=10 of last 12 months including current
    # Trailing 12 months: as_of month and 11 prior
    month_offsets = list(range(12))  # 0 = current month, 11 = 11 months ago
    # Put wins in 10 distinct months including 0
    win_months = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]  # 10 months including current
    # Remaining 2 wins reuse months 1 and 2
    win_month_for_deal = win_months + [1, 2]
    assert len(win_month_for_deal) == 12

    deal_rows: list[dict[str, Any]] = []
    stage_change_rows: list[dict[str, Any]] = []
    open_index = 0
    won_index = 0
    customer_for_won = list(customers)
    rng.shuffle(customer_for_won)
    no_main_contact_deal_indices = {0, 1}  # two New deals without main contact
    # Late / undated / hand-set among open deals by open_index
    late_open = {2, 3, 4}  # 3 late
    undated_open = {5, 6}  # 2 undated
    hand_set_open = {7, 8}  # 2 hand-set

    position_by_stage: dict[str, int] = {s: 0 for s in STAGES}

    for i, stage in enumerate(stage_list):
        created = _utc(as_of - timedelta(days=90 - i), 11, (i * 5) % 60)
        value = 5000 + rng.randint(0, 80) * 500
        probability = USUAL_PROBABILITY[stage]
        close_date: date | None
        main_contact_id: int | None

        if stage == "Won":
            month_back = win_month_for_deal[won_index]
            # Land in that calendar month
            year = as_of.year
            month = as_of.month - month_back
            while month <= 0:
                month += 12
                year -= 1
            day = min(as_of.day, 28)
            close_date = date(year, month, day)
            if close_date > as_of:
                close_date = as_of
            main_contact_id = customer_for_won[won_index % len(customer_for_won)]
            won_index += 1
        elif stage == "Lost":
            close_date = as_of - timedelta(days=20 + i)
            main_contact_id = non_customers[i % len(non_customers)] if non_customers else None
        else:
            # Open deal
            if open_index in undated_open:
                close_date = None
            elif open_index in late_open:
                close_date = as_of - timedelta(days=3 + (open_index % 5))
            else:
                close_date = as_of + timedelta(days=10 + open_index)

            if open_index in hand_set_open:
                # Pick a probability that is not the usual for this stage
                usual = USUAL_PROBABILITY[stage]
                candidates = [p for p in (15, 25, 40, 55, 65, 80) if p != usual]
                probability = candidates[open_index % len(candidates)]

            if i in no_main_contact_deal_indices:
                main_contact_id = None
            else:
                org_id_for_deal = org_ids[i % len(org_ids)]
                same_org_ids = [
                    contact_ids[idx]
                    for idx, row in enumerate(contact_rows)
                    if row["organization_id"] == org_id_for_deal
                ]
                main_contact_id = (
                    same_org_ids[open_index % len(same_org_ids)]
                    if same_org_ids
                    else contact_ids[open_index % len(contact_ids)]
                )
            open_index += 1

        org_id = org_ids[i % len(org_ids)]
        position = position_by_stage[stage]
        position_by_stage[stage] += 1

        deal_rows.append(
            {
                "name": deal_name_pool[i],
                "organization_id": org_id,
                "main_contact_id": main_contact_id,
                "stage": stage,
                "value": value,
                "probability": probability,
                "close_date": close_date,
                "position": position,
                "created_at": created,
                "updated_at": created,
            }
        )

    conn.execute(deals.insert(), deal_rows)
    deal_ids = list(conn.execute(select(deals.c.id).order_by(deals.c.id)).scalars())
    deal_stages = {
        row.id: row.stage
        for row in conn.execute(select(deals.c.id, deals.c.stage)).all()
    }

    for deal_id, stage in deal_stages.items():
        chain = STAGE_CHAIN[stage]
        for step, (frm, to) in enumerate(chain):
            changed = _utc(as_of - timedelta(days=40 - step), 14, (deal_id + step) % 60)
            stage_change_rows.append(
                {
                    "deal_id": deal_id,
                    "from_stage": frm,
                    "to_stage": to,
                    "changed_at": changed,
                }
            )
    if stage_change_rows:
        conn.execute(stage_changes.insert(), stage_change_rows)

    # Activities: 80 total, mix of types and parents; follow-up buckets
    activity_rows: list[dict[str, Any]] = []
    # Reserve specific follow-up slots at the start
    # 0,1 overdue; 2 due today; 3,4 upcoming; 5,6 done; rest free
    follow_up_plan: list[tuple[date | None, bool]] = [
        (as_of - timedelta(days=5), False),
        (as_of - timedelta(days=2), False),
        (as_of, False),
        (as_of + timedelta(days=3), False),
        (as_of + timedelta(days=10), False),
        (as_of - timedelta(days=1), True),
        (as_of + timedelta(days=7), True),
    ]
    while len(follow_up_plan) < ACTIVITY_COUNT:
        follow_up_plan.append((None, False))

    for i in range(ACTIVITY_COUNT):
        created_day = as_of - timedelta(days=(i % 60) + 1)
        occurred = _utc(created_day, 8 + (i % 10), (i * 7) % 60)
        act_type = ACTIVITY_TYPES[i % 3]
        description = NOTE_LINES[i % len(NOTE_LINES)]
        if i % 5 == 0:
            description = f"{description} (#{i + 1})"

        follow_up_date, follow_up_done = follow_up_plan[i]
        if follow_up_date is None:
            follow_up_done = False

        # Alternate parents: contacts and deals
        if i % 2 == 0:
            contact_id = contact_ids[i % len(contact_ids)]
            deal_id = None
        else:
            contact_id = None
            deal_id = deal_ids[i % len(deal_ids)]

        activity_rows.append(
            {
                "type": act_type,
                "description": description,
                "occurred_at": occurred,
                "follow_up_date": follow_up_date,
                "follow_up_done": follow_up_done,
                "contact_id": contact_id,
                "deal_id": deal_id,
                "created_at": occurred,
                "updated_at": occurred,
            }
        )

    conn.execute(activities.insert(), activity_rows)


def seed_database(engine: Engine | None = None, *, replace: bool = True) -> None:
    """Create tables and load sample data. replace=True always wipes; False only if empty."""
    engine = engine or get_engine()
    create_tables(engine)
    try:
        with engine.begin() as conn:
            if not replace and not organizations_empty(conn):
                return
            insert_sample_data(conn)
    except OperationalError as exc:
        if _is_locked(exc):
            print(
                "Database is locked. Stop `npm run dev` and try again.",
                file=sys.stderr,
            )
            raise SystemExit(1) from exc
        raise


def seed_if_empty(engine: Engine | None = None) -> None:
    seed_database(engine, replace=False)


def main() -> None:
    reset_engine()
    try:
        seed_database(replace=True)
    except SystemExit:
        raise
    except OperationalError as exc:
        if _is_locked(exc):
            print(
                "Database is locked. Stop `npm run dev` and try again.",
                file=sys.stderr,
            )
            raise SystemExit(1) from exc
        raise
    print(f"Seeded sample data into {resolve_db_path()}")


if __name__ == "__main__":
    main()
