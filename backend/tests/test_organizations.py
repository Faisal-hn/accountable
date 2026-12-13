"""Organization API and delete rules."""

from __future__ import annotations

from datetime import datetime, timezone

from fastapi.testclient import TestClient
from sqlalchemy import func, select

from backend.db import get_engine
from backend.schema import activities, contacts, deals, organizations


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _insert_org(name: str = "Acme Corp", **extra) -> int:
    engine = get_engine()
    now = _now()
    values = {
        "name": name,
        "website": None,
        "industry": None,
        "notes": None,
        "created_at": now,
        "updated_at": now,
        **extra,
    }
    with engine.begin() as conn:
        result = conn.execute(organizations.insert().values(**values))
        return int(result.inserted_primary_key[0])


def _insert_contact(organization_id: int | None, name: str = "Pat Lee") -> int:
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
                status="Lead",
                created_at=now,
                updated_at=now,
            )
        )
        return int(result.inserted_primary_key[0])


def _insert_deal(
    organization_id: int | None,
    *,
    name: str = "Pilot",
    stage: str = "New",
    value: int = 1000,
    probability: int = 10,
) -> int:
    engine = get_engine()
    now = _now()
    with engine.begin() as conn:
        result = conn.execute(
            deals.insert().values(
                name=name,
                organization_id=organization_id,
                main_contact_id=None,
                stage=stage,
                value=value,
                probability=probability,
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


def test_create_requires_name(client: TestClient) -> None:
    response = client.post("/api/organizations", json={"website": "https://x.example"})
    assert response.status_code == 422
    detail = response.json()["detail"]
    assert "name" in detail

    response = client.post("/api/organizations", json={"name": "   "})
    assert response.status_code == 422
    assert "name" in response.json()["detail"]


def test_website_gains_a_scheme(client: TestClient) -> None:
    response = client.post(
        "/api/organizations",
        json={"name": "Acme", "website": "acme.example"},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["website"] == "https://acme.example"

    response = client.post(
        "/api/organizations",
        json={"name": "Beta", "website": "http://beta.example"},
    )
    assert response.status_code == 200
    assert response.json()["website"] == "http://beta.example"


def test_list_includes_open_value(client: TestClient) -> None:
    org_id = _insert_org("List Co", industry="Software")
    _insert_contact(org_id, "Ada")
    _insert_contact(org_id, "Bea")
    _insert_deal(org_id, name="Open A", stage="New", value=1000)
    _insert_deal(org_id, name="Open B", stage="Proposal", value=2500)
    _insert_deal(org_id, name="Closed", stage="Won", value=9000)

    response = client.get("/api/organizations")
    assert response.status_code == 200
    rows = response.json()
    row = next(r for r in rows if r["id"] == org_id)
    assert row["contact_count"] == 2
    assert row["open_deal_count"] == 2
    assert row["open_value"] == 3500


def test_get_includes_contacts_and_deals(client: TestClient) -> None:
    org_id = _insert_org("Get Co")
    _insert_contact(org_id, "Casey")
    _insert_deal(org_id, name="Deal One", stage="Qualified", value=4000)

    response = client.get(f"/api/organizations/{org_id}")
    assert response.status_code == 200
    body = response.json()
    assert body["name"] == "Get Co"
    assert len(body["contacts"]) == 1
    assert body["contacts"][0]["name"] == "Casey"
    assert len(body["deals"]) == 1
    assert body["deals"][0]["name"] == "Deal One"
    assert body["open_pipeline_value"] == 4000
    assert body["value_won"] == 0


def test_delete_unlinks_and_keeps_records(client: TestClient) -> None:
    org_id = _insert_org("Delete Co")
    contact_id = _insert_contact(org_id, "Dana")
    deal_id = _insert_deal(org_id, name="Keep me", stage="New", value=500)
    contact_activity = _insert_activity(contact_id=contact_id)
    deal_activity = _insert_activity(deal_id=deal_id)

    preview = client.get(f"/api/organizations/{org_id}/delete-preview")
    assert preview.status_code == 200
    assert preview.json() == {"contact_count": 1, "deal_count": 1}

    deleted = client.delete(f"/api/organizations/{org_id}")
    assert deleted.status_code == 200
    assert deleted.json() == {"contact_count": 1, "deal_count": 1}

    assert client.get(f"/api/organizations/{org_id}").status_code == 404

    engine = get_engine()
    with engine.connect() as conn:
        contact = conn.execute(
            select(contacts).where(contacts.c.id == contact_id)
        ).one()
        assert contact.organization_id is None
        deal = conn.execute(select(deals).where(deals.c.id == deal_id)).one()
        assert deal.organization_id is None
        assert (
            conn.execute(
                select(func.count())
                .select_from(activities)
                .where(activities.c.id.in_([contact_activity, deal_activity]))
            ).scalar_one()
            == 2
        )
        assert (
            conn.execute(
                select(func.count())
                .select_from(organizations)
                .where(organizations.c.id == org_id)
            ).scalar_one()
            == 0
        )


def test_unknown_organization_is_404(client: TestClient) -> None:
    assert client.get("/api/organizations/99999").status_code == 404
    assert client.patch("/api/organizations/99999", json={"name": "X"}).status_code == 404
    assert client.get("/api/organizations/99999/delete-preview").status_code == 404
    assert client.delete("/api/organizations/99999").status_code == 404
