"""Deal API, expected revenue, win/loss/reopen, late, orphan, delete."""

from __future__ import annotations

from datetime import datetime, timezone

from fastapi.testclient import TestClient
from sqlalchemy import func, select

from backend.db import get_engine
from backend.schema import activities, contacts, deals, organizations, stage_changes
from backend.stages import expected_revenue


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


def _insert_activity(*, deal_id: int) -> int:
    engine = get_engine()
    now = _now()
    with engine.begin() as conn:
        result = conn.execute(
            activities.insert().values(
                type="Note",
                description="Note",
                occurred_at=now,
                follow_up_date=None,
                follow_up_done=False,
                contact_id=None,
                deal_id=deal_id,
                created_at=now,
                updated_at=now,
            )
        )
        return int(result.inserted_primary_key[0])


def _stage_change_count(deal_id: int) -> int:
    engine = get_engine()
    with engine.connect() as conn:
        return int(
            conn.execute(
                select(func.count())
                .select_from(stage_changes)
                .where(stage_changes.c.deal_id == deal_id)
            ).scalar_one()
        )


def test_create_requires_organization_name_and_value(client: TestClient) -> None:
    org_id = _insert_org()

    missing_org = client.post(
        "/api/deals",
        json={"name": "Pilot", "value": 1000},
    )
    assert missing_org.status_code == 422
    assert "organization_id" in missing_org.json()["detail"]

    missing_name = client.post(
        "/api/deals",
        json={"organization_id": org_id, "value": 1000},
    )
    assert missing_name.status_code == 422
    assert "name" in missing_name.json()["detail"]

    missing_value = client.post(
        "/api/deals",
        json={"name": "Pilot", "organization_id": org_id},
    )
    assert missing_value.status_code == 422
    assert "value" in missing_value.json()["detail"]

    fraction = client.post(
        "/api/deals",
        json={"name": "Pilot", "organization_id": org_id, "value": 10.5},
    )
    assert fraction.status_code == 422
    assert "value" in fraction.json()["detail"]

    negative = client.post(
        "/api/deals",
        json={"name": "Pilot", "organization_id": org_id, "value": -1},
    )
    assert negative.status_code == 422
    assert "value" in negative.json()["detail"]

    created = client.post(
        "/api/deals",
        json={"name": "Pilot", "organization_id": org_id, "value": 1000},
    )
    assert created.status_code == 200
    body = created.json()
    assert body["name"] == "Pilot"
    assert body["organization_id"] == org_id
    assert body["main_contact_id"] is None
    assert body["stage"] == "New"
    assert body["probability"] == 10
    assert body["expected_revenue"] == expected_revenue(1000, 10)
    assert body["probability_set_by_hand"] is False
    assert _stage_change_count(body["id"]) == 0


def test_expected_revenue_rounds_half_up(client: TestClient) -> None:
    org_id = _insert_org()
    a = client.post(
        "/api/deals",
        json={
            "name": "Half A",
            "organization_id": org_id,
            "value": 1,
            "probability": 50,
        },
    ).json()
    b = client.post(
        "/api/deals",
        json={
            "name": "Half B",
            "organization_id": org_id,
            "value": 3,
            "probability": 50,
        },
    ).json()
    assert a["expected_revenue"] == 1
    assert b["expected_revenue"] == 2
    assert a["expected_revenue"] + b["expected_revenue"] == 3


def test_hand_set_probability_is_kept_until_the_stage_changes(
    client: TestClient,
) -> None:
    org_id = _insert_org()
    created = client.post(
        "/api/deals",
        json={
            "name": "Hand set",
            "organization_id": org_id,
            "value": 10000,
            "probability": 40,
        },
    )
    assert created.status_code == 200
    deal = created.json()
    assert deal["probability"] == 40
    assert deal["probability_set_by_hand"] is True
    assert deal["stage"] == "New"

    moved = client.post(
        f"/api/deals/{deal['id']}/move",
        json={"stage": "Qualified", "index": 0},
    )
    assert moved.status_code == 200
    after = moved.json()["deal"]
    assert after["stage"] == "Qualified"
    assert after["probability"] == 30
    assert after["probability_set_by_hand"] is False


def test_won_and_lost_reject_an_override(client: TestClient) -> None:
    org_id = _insert_org()
    deal = client.post(
        "/api/deals",
        json={"name": "Close me", "organization_id": org_id, "value": 5000},
    ).json()

    won = client.patch(
        f"/api/deals/{deal['id']}",
        json={"stage": "Won", "probability": 55},
    )
    assert won.status_code == 200
    assert won.json()["probability"] == 100

    # Reopen then lose with an override
    client.post(
        f"/api/deals/{deal['id']}/move",
        json={"stage": "Proposal", "index": 0},
    )
    lost = client.patch(
        f"/api/deals/{deal['id']}",
        json={"stage": "Lost", "probability": 40},
    )
    assert lost.status_code == 200
    assert lost.json()["probability"] == 0


def test_late_deals(client: TestClient) -> None:
    org_id = _insert_org()
    late = client.post(
        "/api/deals",
        json={
            "name": "Late deal",
            "organization_id": org_id,
            "value": 1000,
            "close_date": "2026-06-10",
        },
    ).json()
    assert late["days_late"] == 5

    undated = client.post(
        "/api/deals",
        json={"name": "Undated", "organization_id": org_id, "value": 1000},
    ).json()
    assert undated["days_late"] is None

    won = client.post(
        "/api/deals",
        json={
            "name": "Won late date",
            "organization_id": org_id,
            "value": 1000,
            "stage": "New",
            "close_date": "2026-06-01",
        },
    ).json()
    moved_won = client.post(
        f"/api/deals/{won['id']}/move",
        json={"stage": "Won", "index": 0},
    ).json()["deal"]
    assert moved_won["days_late"] is None

    lost = client.post(
        "/api/deals",
        json={
            "name": "Lost late date",
            "organization_id": org_id,
            "value": 1000,
            "close_date": "2026-06-01",
        },
    ).json()
    moved_lost = client.post(
        f"/api/deals/{lost['id']}/move",
        json={"stage": "Lost", "index": 0},
    ).json()["deal"]
    assert moved_lost["days_late"] is None


def test_mark_won_sets_close_date_and_promotes_the_contact(client: TestClient) -> None:
    org_id = _insert_org()
    contact_id = _insert_contact(
        name="Priya Shah", organization_id=org_id, status="Qualified"
    )
    deal = client.post(
        "/api/deals",
        json={
            "name": "Kiln monitoring",
            "organization_id": org_id,
            "main_contact_id": contact_id,
            "value": 12000,
        },
    ).json()

    moved = client.post(
        f"/api/deals/{deal['id']}/move",
        json={"stage": "Won", "index": 0},
    )
    assert moved.status_code == 200
    body = moved.json()
    assert body["deal"]["stage"] == "Won"
    assert body["deal"]["probability"] == 100
    assert body["deal"]["close_date"] == "2026-06-15"
    assert body["marked"] == "won"
    assert body["close_date"] == "2026-06-15"
    assert body["contact_became_customer"] is True
    assert body["contact_name"] == "Priya Shah"

    contact = client.get(f"/api/contacts/{contact_id}").json()
    assert contact["status"] == "Customer"

    # Already a customer: not flagged again
    deal2 = client.post(
        "/api/deals",
        json={
            "name": "Another",
            "organization_id": org_id,
            "main_contact_id": contact_id,
            "value": 1000,
        },
    ).json()
    again = client.post(
        f"/api/deals/{deal2['id']}/move",
        json={"stage": "Won", "index": 0},
    ).json()
    assert again["contact_became_customer"] is False
    assert again["contact_name"] == "Priya Shah"


def test_mark_lost_does_not_change_the_contact(client: TestClient) -> None:
    org_id = _insert_org()
    contact_id = _insert_contact(
        name="Sam Lee", organization_id=org_id, status="Qualified"
    )
    deal = client.post(
        "/api/deals",
        json={
            "name": "Lost deal",
            "organization_id": org_id,
            "main_contact_id": contact_id,
            "value": 8000,
        },
    ).json()

    moved = client.post(
        f"/api/deals/{deal['id']}/move",
        json={"stage": "Lost", "index": 0},
    ).json()
    assert moved["deal"]["stage"] == "Lost"
    assert moved["deal"]["probability"] == 0
    assert moved["deal"]["close_date"] == "2026-06-15"
    assert moved["marked"] == "lost"
    assert moved["contact_became_customer"] is False

    contact = client.get(f"/api/contacts/{contact_id}").json()
    assert contact["status"] == "Qualified"


def test_create_at_won_sets_close_date_and_promotes_contact(client: TestClient) -> None:
    """Column-add into Won applies the same close-date and Customer rules as move."""
    org_id = _insert_org()
    contact_id = _insert_contact(
        name="Jordan Lee", organization_id=org_id, status="Lead"
    )

    created = client.post(
        "/api/deals",
        json={
            "name": "Created won",
            "organization_id": org_id,
            "main_contact_id": contact_id,
            "value": 5000,
            "stage": "Won",
            "close_date": "2026-01-01",
            "probability": 55,
        },
    )
    assert created.status_code == 200
    body = created.json()
    assert body["stage"] == "Won"
    assert body["probability"] == 100
    assert body["close_date"] == "2026-06-15"
    assert _stage_change_count(body["id"]) == 0

    contact = client.get(f"/api/contacts/{contact_id}").json()
    assert contact["status"] == "Customer"


def test_create_at_lost_sets_close_date_without_stage_change(
    client: TestClient,
) -> None:
    org_id = _insert_org()
    contact_id = _insert_contact(
        name="Casey Ng", organization_id=org_id, status="Qualified"
    )

    created = client.post(
        "/api/deals",
        json={
            "name": "Created lost",
            "organization_id": org_id,
            "main_contact_id": contact_id,
            "value": 3000,
            "stage": "Lost",
        },
    )
    assert created.status_code == 200
    body = created.json()
    assert body["stage"] == "Lost"
    assert body["probability"] == 0
    assert body["close_date"] == "2026-06-15"
    assert _stage_change_count(body["id"]) == 0

    contact = client.get(f"/api/contacts/{contact_id}").json()
    assert contact["status"] == "Qualified"


def test_reopen_keeps_the_close_date_and_the_status(client: TestClient) -> None:
    org_id = _insert_org()
    contact_id = _insert_contact(
        name="Alex Kim", organization_id=org_id, status="Qualified"
    )
    deal = client.post(
        "/api/deals",
        json={
            "name": "Reopen me",
            "organization_id": org_id,
            "main_contact_id": contact_id,
            "value": 9000,
        },
    ).json()
    client.post(f"/api/deals/{deal['id']}/move", json={"stage": "Won", "index": 0})

    reopened = client.post(
        f"/api/deals/{deal['id']}/move",
        json={"stage": "Negotiation", "index": 0},
    ).json()
    assert reopened["deal"]["stage"] == "Negotiation"
    assert reopened["deal"]["probability"] == 70
    assert reopened["deal"]["close_date"] == "2026-06-15"
    assert reopened["marked"] is None

    contact = client.get(f"/api/contacts/{contact_id}").json()
    assert contact["status"] == "Customer"


def test_orphan_deal_requires_an_organization_on_the_next_save(
    client: TestClient,
) -> None:
    org_id = _insert_org("Doomed Co")
    other_id = _insert_org("Survivor Co")
    deal = client.post(
        "/api/deals",
        json={"name": "Orphan", "organization_id": org_id, "value": 2000},
    ).json()

    deleted = client.delete(f"/api/organizations/{org_id}")
    assert deleted.status_code == 200

    orphan = client.get(f"/api/deals/{deal['id']}").json()
    assert orphan["organization_id"] is None

    bad = client.patch(
        f"/api/deals/{deal['id']}",
        json={"name": "Still orphan"},
    )
    assert bad.status_code == 422
    assert "organization_id" in bad.json()["detail"]

    good = client.patch(
        f"/api/deals/{deal['id']}",
        json={"name": "Adopted", "organization_id": other_id},
    )
    assert good.status_code == 200
    assert good.json()["organization_id"] == other_id
    assert good.json()["name"] == "Adopted"


def test_delete_removes_activities_and_stage_changes(client: TestClient) -> None:
    org_id = _insert_org("Keep Org")
    contact_id = _insert_contact(name="Keep Contact", organization_id=org_id)
    deal = client.post(
        "/api/deals",
        json={
            "name": "Delete me",
            "organization_id": org_id,
            "main_contact_id": contact_id,
            "value": 3000,
        },
    ).json()
    deal_id = deal["id"]
    client.post(f"/api/deals/{deal_id}/move", json={"stage": "Qualified", "index": 0})
    client.post(f"/api/deals/{deal_id}/move", json={"stage": "Proposal", "index": 0})
    _insert_activity(deal_id=deal_id)
    _insert_activity(deal_id=deal_id)

    preview = client.get(f"/api/deals/{deal_id}/delete-preview")
    assert preview.status_code == 200
    assert preview.json() == {"activity_count": 2, "stage_change_count": 2}

    deleted = client.delete(f"/api/deals/{deal_id}")
    assert deleted.status_code == 200
    assert deleted.json() == {"activity_count": 2, "stage_change_count": 2}
    assert client.get(f"/api/deals/{deal_id}").status_code == 404

    assert client.get(f"/api/organizations/{org_id}").status_code == 200
    assert client.get(f"/api/contacts/{contact_id}").status_code == 200

    engine = get_engine()
    with engine.connect() as conn:
        assert (
            conn.execute(
                select(func.count())
                .select_from(activities)
                .where(activities.c.deal_id == deal_id)
            ).scalar_one()
            == 0
        )
        assert (
            conn.execute(
                select(func.count())
                .select_from(stage_changes)
                .where(stage_changes.c.deal_id == deal_id)
            ).scalar_one()
            == 0
        )
        assert (
            conn.execute(
                select(func.count())
                .select_from(organizations)
                .where(organizations.c.id == org_id)
            ).scalar_one()
            == 1
        )
        assert (
            conn.execute(
                select(func.count())
                .select_from(contacts)
                .where(contacts.c.id == contact_id)
            ).scalar_one()
            == 1
        )
