"""Contact API and delete rules."""

from __future__ import annotations

from datetime import datetime, timezone

from fastapi.testclient import TestClient
from sqlalchemy import func, select

from backend.db import get_engine
from backend.schema import activities, contacts, deals, organizations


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
    email: str | None = None,
) -> int:
    engine = get_engine()
    now = _now()
    with engine.begin() as conn:
        result = conn.execute(
            contacts.insert().values(
                name=name,
                email=email,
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
    organization_id: int | None,
    *,
    name: str = "Pilot",
    main_contact_id: int | None = None,
    stage: str = "New",
    value: int = 1000,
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
                value=value,
                probability=10,
                close_date=None,
                position=0,
                created_at=now,
                updated_at=now,
            )
        )
        return int(result.inserted_primary_key[0])


def _insert_activity(*, contact_id: int | None = None, deal_id: int | None = None) -> int:
    engine = get_engine()
    now = _now()
    with engine.begin() as conn:
        result = conn.execute(
            activities.insert().values(
                type="Note",
                description="Follow up",
                occurred_at=now,
                follow_up_date=None,
                follow_up_done=False,
                contact_id=contact_id,
                deal_id=deal_id,
                created_at=now,
                updated_at=now,
            )
        )
        return int(result.inserted_primary_key[0])


def test_new_contact_starts_as_lead(client: TestClient) -> None:
    response = client.post("/api/contacts", json={"name": "Jane Park"})
    assert response.status_code == 200
    body = response.json()
    assert body["name"] == "Jane Park"
    assert body["status"] == "Lead"
    assert body["organization_id"] is None
    assert body["organization_name"] is None


def test_email_must_look_like_an_email(client: TestClient) -> None:
    bad = client.post(
        "/api/contacts",
        json={"name": "Bad Email", "email": "not-an-email"},
    )
    assert bad.status_code == 422
    assert "email" in bad.json()["detail"]

    blank = client.post(
        "/api/contacts",
        json={"name": "Blank Email", "email": ""},
    )
    assert blank.status_code == 200
    assert blank.json()["email"] is None

    good = client.post(
        "/api/contacts",
        json={"name": "Good Email", "email": "good@example.com"},
    )
    assert good.status_code == 200
    assert good.json()["email"] == "good@example.com"


def test_status_filter(client: TestClient) -> None:
    _insert_contact(name="Lead One", status="Lead")
    _insert_contact(name="Lead Two", status="Lead")
    _insert_contact(name="Qualified One", status="Qualified")
    _insert_contact(name="Customer One", status="Customer")

    response = client.get("/api/contacts", params={"status": "Lead"})
    assert response.status_code == 200
    rows = response.json()
    assert len(rows) == 2
    assert all(r["status"] == "Lead" for r in rows)
    assert {r["name"] for r in rows} == {"Lead One", "Lead Two"}


def test_delete_clears_main_contact_and_drops_contact_activities(
    client: TestClient,
) -> None:
    org_id = _insert_org("Delete Contact Co")
    contact_id = _insert_contact(name="Jane Park", organization_id=org_id, status="Qualified")
    deal_a = _insert_deal(org_id, name="Deal A", main_contact_id=contact_id)
    deal_b = _insert_deal(org_id, name="Deal B", main_contact_id=contact_id)
    contact_activity = _insert_activity(contact_id=contact_id)
    deal_activity = _insert_activity(deal_id=deal_a)
    _insert_activity(contact_id=contact_id)

    preview = client.get(f"/api/contacts/{contact_id}/delete-preview")
    assert preview.status_code == 200
    assert preview.json() == {"deal_count": 2, "activity_count": 2}

    deleted = client.delete(f"/api/contacts/{contact_id}")
    assert deleted.status_code == 200
    assert deleted.json() == {"deal_count": 2, "activity_count": 2}

    assert client.get(f"/api/contacts/{contact_id}").status_code == 404

    engine = get_engine()
    with engine.connect() as conn:
        for deal_id in (deal_a, deal_b):
            deal = conn.execute(select(deals).where(deals.c.id == deal_id)).one()
            assert deal.main_contact_id is None
        assert (
            conn.execute(
                select(func.count())
                .select_from(activities)
                .where(activities.c.contact_id == contact_id)
            ).scalar_one()
            == 0
        )
        assert (
            conn.execute(
                select(func.count())
                .select_from(activities)
                .where(activities.c.id == deal_activity)
            ).scalar_one()
            == 1
        )
        assert (
            conn.execute(
                select(func.count())
                .select_from(activities)
                .where(activities.c.id == contact_activity)
            ).scalar_one()
            == 0
        )
        assert (
            conn.execute(
                select(func.count())
                .select_from(contacts)
                .where(contacts.c.id == contact_id)
            ).scalar_one()
            == 0
        )
