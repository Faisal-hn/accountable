"""Activity API, parent rules, timelines, follow-up done, delete."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient
from sqlalchemy import func, select

from backend.db import get_engine
from backend.schema import activities, contacts, deals, organizations, stage_changes


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _insert_org(name: str = "Acme Corp") -> int:
    engine = get_engine()
    now = _now()
    with engine.begin() as conn:
        result = conn.execute(
            organizations.insert().values(
                name=name,
                website=None,
                industry=None,
                notes=None,
                created_at=now,
                updated_at=now,
            )
        )
        return int(result.inserted_primary_key[0])


def _insert_contact(
    *,
    name: str = "Pat Lee",
    organization_id: int | None = None,
    status: str = "Lead",
) -> int:
    engine = get_engine()
    now = _now()
    with engine.begin() as conn:
        result = conn.execute(
            contacts.insert().values(
                name=name,
                email=None,
                phone=None,
                job_title=None,
                organization_id=organization_id,
                status=status,
                created_at=now,
                updated_at=now,
            )
        )
        return int(result.inserted_primary_key[0])


def _insert_deal(
    *,
    name: str = "Pilot",
    organization_id: int,
    main_contact_id: int | None = None,
    stage: str = "New",
) -> int:
    engine = get_engine()
    now = _now()
    with engine.begin() as conn:
        result = conn.execute(
            deals.insert().values(
                name=name,
                organization_id=organization_id,
                main_contact_id=main_contact_id,
                stage=stage,
                value=10000,
                probability=10,
                close_date=None,
                position=0,
                created_at=now,
                updated_at=now,
            )
        )
        return int(result.inserted_primary_key[0])


def test_activity_needs_exactly_one_parent(client: TestClient) -> None:
    org_id = _insert_org()
    contact_id = _insert_contact(organization_id=org_id)
    deal_id = _insert_deal(organization_id=org_id)
    when = _now().isoformat()

    neither = client.post(
        "/api/activities",
        json={"description": "Hello", "occurred_at": when},
    )
    assert neither.status_code == 422
    detail = neither.json()["detail"]
    assert "contact_id" in detail or "deal_id" in detail

    both = client.post(
        "/api/activities",
        json={
            "description": "Hello",
            "occurred_at": when,
            "contact_id": contact_id,
            "deal_id": deal_id,
        },
    )
    assert both.status_code == 422

    ok_contact = client.post(
        "/api/activities",
        json={
            "description": "On contact",
            "occurred_at": when,
            "contact_id": contact_id,
        },
    )
    assert ok_contact.status_code == 200
    assert ok_contact.json()["contact_id"] == contact_id
    assert ok_contact.json()["deal_id"] is None

    ok_deal = client.post(
        "/api/activities",
        json={
            "description": "On deal",
            "occurred_at": when,
            "deal_id": deal_id,
        },
    )
    assert ok_deal.status_code == 200
    assert ok_deal.json()["deal_id"] == deal_id
    assert ok_deal.json()["contact_id"] is None


def test_patch_cannot_move_the_activity_to_the_other_kind(client: TestClient) -> None:
    org_id = _insert_org()
    contact_id = _insert_contact(organization_id=org_id)
    deal_id = _insert_deal(organization_id=org_id)
    when = _now().isoformat()

    created = client.post(
        "/api/activities",
        json={
            "description": "Stay on contact",
            "occurred_at": when,
            "contact_id": contact_id,
        },
    )
    assert created.status_code == 200
    activity_id = created.json()["id"]

    moved = client.patch(
        f"/api/activities/{activity_id}",
        json={"deal_id": deal_id, "contact_id": None},
    )
    assert moved.status_code == 422

    still = client.patch(
        f"/api/activities/{activity_id}",
        json={"description": "Edited"},
    )
    assert still.status_code == 200
    assert still.json()["contact_id"] == contact_id
    assert still.json()["deal_id"] is None
    assert still.json()["description"] == "Edited"


def test_done_requires_a_follow_up_date(client: TestClient) -> None:
    org_id = _insert_org()
    contact_id = _insert_contact(organization_id=org_id)
    when = _now().isoformat()

    created = client.post(
        "/api/activities",
        json={
            "description": "Call back",
            "occurred_at": when,
            "contact_id": contact_id,
            "follow_up_date": "2026-06-20",
            "follow_up_done": False,
        },
    )
    assert created.status_code == 200
    activity_id = created.json()["id"]
    assert created.json()["follow_up_done"] is False

    no_date_done = client.post(
        "/api/activities",
        json={
            "description": "Bad",
            "occurred_at": when,
            "contact_id": contact_id,
            "follow_up_done": True,
        },
    )
    assert no_date_done.status_code == 422

    marked = client.patch(
        f"/api/activities/{activity_id}",
        json={"follow_up_done": True},
    )
    assert marked.status_code == 200
    assert marked.json()["follow_up_done"] is True

    cleared = client.patch(
        f"/api/activities/{activity_id}",
        json={"follow_up_date": None},
    )
    assert cleared.status_code == 200
    assert cleared.json()["follow_up_date"] is None
    assert cleared.json()["follow_up_done"] is False


def test_deal_timeline_is_newest_first(client: TestClient) -> None:
    org_id = _insert_org()
    contact_id = _insert_contact(organization_id=org_id)
    other_contact = _insert_contact(name="Other", organization_id=org_id)
    deal_id = _insert_deal(
        name="Kiln",
        organization_id=org_id,
        main_contact_id=contact_id,
        stage="Proposal",
    )
    moved = client.post(
        f"/api/deals/{deal_id}/move",
        json={"stage": "Negotiation", "index": 0},
    )
    assert moved.status_code == 200

    older = (_now() - timedelta(hours=2)).isoformat()
    newer = (_now() - timedelta(minutes=5)).isoformat()

    client.post(
        "/api/activities",
        json={
            "description": "Older deal note",
            "occurred_at": older,
            "deal_id": deal_id,
            "type": "Note",
        },
    )
    client.post(
        "/api/activities",
        json={
            "description": "Newer deal note",
            "occurred_at": newer,
            "deal_id": deal_id,
            "type": "Call",
        },
    )
    client.post(
        "/api/activities",
        json={
            "description": "Contact-only note",
            "occurred_at": _now().isoformat(),
            "contact_id": other_contact,
        },
    )

    timeline = client.get(f"/api/deals/{deal_id}/timeline")
    assert timeline.status_code == 200
    entries = timeline.json()
    assert len(entries) >= 3
    descriptions = [e["description"] for e in entries]
    assert "Contact-only note" not in descriptions
    assert "Moved from Proposal to Negotiation" in descriptions
    assert descriptions.index("Newer deal note") < descriptions.index("Older deal note")
    # Newest first overall
    ats = [e["at"] for e in entries]
    assert ats == sorted(ats, reverse=True)


def test_contact_timeline_includes_their_deals(client: TestClient) -> None:
    org_id = _insert_org()
    contact_id = _insert_contact(organization_id=org_id)
    deal_id = _insert_deal(
        name="Northwind rollout",
        organization_id=org_id,
        main_contact_id=contact_id,
        stage="Qualified",
    )
    moved = client.post(
        f"/api/deals/{deal_id}/move",
        json={"stage": "Proposal", "index": 0},
    )
    assert moved.status_code == 200

    when = _now().isoformat()
    client.post(
        "/api/activities",
        json={
            "description": "Own contact note",
            "occurred_at": when,
            "contact_id": contact_id,
        },
    )
    client.post(
        "/api/activities",
        json={
            "description": "Deal call",
            "occurred_at": when,
            "deal_id": deal_id,
            "type": "Call",
        },
    )

    timeline = client.get(f"/api/contacts/{contact_id}/timeline")
    assert timeline.status_code == 200
    entries = timeline.json()
    descriptions = [e["description"] for e in entries]
    assert "Own contact note" in descriptions
    assert "Deal call" in descriptions
    assert "Moved from Qualified to Proposal" in descriptions

    deal_entries = [e for e in entries if e.get("deal_id") == deal_id]
    assert deal_entries
    for entry in deal_entries:
        assert entry.get("deal_name") == "Northwind rollout"


def test_delete_activity_leaves_the_parent(client: TestClient) -> None:
    org_id = _insert_org()
    contact_id = _insert_contact(organization_id=org_id)
    deal_id = _insert_deal(organization_id=org_id, main_contact_id=contact_id)
    when = _now().isoformat()

    created = client.post(
        "/api/activities",
        json={
            "description": "To delete",
            "occurred_at": when,
            "deal_id": deal_id,
        },
    )
    assert created.status_code == 200
    activity_id = created.json()["id"]

    deleted = client.delete(f"/api/activities/{activity_id}")
    assert deleted.status_code == 200

    engine = get_engine()
    with engine.connect() as conn:
        activity_count = conn.execute(
            select(func.count())
            .select_from(activities)
            .where(activities.c.id == activity_id)
        ).scalar_one()
        deal_count = conn.execute(
            select(func.count()).select_from(deals).where(deals.c.id == deal_id)
        ).scalar_one()
        contact_count = conn.execute(
            select(func.count())
            .select_from(contacts)
            .where(contacts.c.id == contact_id)
        ).scalar_one()
        stage_count = conn.execute(
            select(func.count())
            .select_from(stage_changes)
            .where(stage_changes.c.deal_id == deal_id)
        ).scalar_one()

    assert activity_count == 0
    assert deal_count == 1
    assert contact_count == 1
    assert stage_count == 0

    assert client.get(f"/api/deals/{deal_id}").status_code == 200
    assert client.get(f"/api/contacts/{contact_id}").status_code == 200
