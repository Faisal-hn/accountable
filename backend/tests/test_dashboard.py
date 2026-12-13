"""Dashboard figures, charts, funnel, follow-ups, and recent activity."""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone

from fastapi.testclient import TestClient

from backend.db import get_engine
from backend.schema import contacts, deals, organizations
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


def _insert_deal(
    *,
    name: str,
    organization_id: int,
    stage: str,
    value: int,
    probability: int,
    close_date: date | None = None,
    main_contact_id: int | None = None,
    position: int = 0,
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
                probability=probability,
                close_date=close_date,
                position=position,
                created_at=now,
                updated_at=now,
            )
        )
        return int(result.inserted_primary_key[0])


def test_twelve_months_include_zeros(client: TestClient) -> None:
    org_id = _insert_org()
    # Wins in current month (Jun 2026) and one earlier month; leave a gap at zero.
    _insert_deal(
        name="June win",
        organization_id=org_id,
        stage="Won",
        value=10000,
        probability=100,
        close_date=date(2026, 6, 10),
    )
    _insert_deal(
        name="April win",
        organization_id=org_id,
        stage="Won",
        value=5000,
        probability=100,
        close_date=date(2026, 4, 5),
    )

    body = client.get("/api/dashboard").json()
    revenue = body["revenue_by_month"]
    deals_m = body["deals_by_month"]

    assert len(revenue) == 12
    assert len(deals_m) == 12
    assert revenue[-1]["month"] == "2026-06"
    assert deals_m[-1]["month"] == "2026-06"
    assert revenue[0]["month"] == "2025-07"

    by_month = {row["month"]: row for row in revenue}
    assert by_month["2026-06"]["value"] == 10000
    assert by_month["2026-04"]["value"] == 5000
    # A month with no win is present at 0 (e.g. May 2026).
    assert by_month["2026-05"]["value"] == 0
    assert {row["month"]: row["count"] for row in deals_m}["2026-05"] == 0

    assert body["revenue_won"] == 15000
    assert body["deals_won"] == 2


def test_open_pipeline_excludes_won_and_lost(client: TestClient) -> None:
    org_id = _insert_org()
    _insert_deal(
        name="Open A",
        organization_id=org_id,
        stage="New",
        value=1000,
        probability=10,
    )
    _insert_deal(
        name="Open B",
        organization_id=org_id,
        stage="Proposal",
        value=3,
        probability=50,
    )
    _insert_deal(
        name="Won skip",
        organization_id=org_id,
        stage="Won",
        value=99999,
        probability=100,
        close_date=date(2026, 6, 1),
    )
    _insert_deal(
        name="Lost skip",
        organization_id=org_id,
        stage="Lost",
        value=88888,
        probability=0,
        close_date=date(2026, 6, 1),
    )

    body = client.get("/api/dashboard").json()
    assert body["open_pipeline_value"] == 1003
    assert body["open_count"] == 2
    # Sum of rounded per-deal amounts: 1000@10% → 100, 3@50% → 2
    assert body["expected_revenue"] == expected_revenue(1000, 10) + expected_revenue(
        3, 50
    )
    assert body["expected_revenue"] == 102


def test_funnel_matches_the_open_stages(client: TestClient) -> None:
    org_id = _insert_org()
    _insert_deal(
        name="N1",
        organization_id=org_id,
        stage="New",
        value=10000,
        probability=10,
    )
    _insert_deal(
        name="Q1",
        organization_id=org_id,
        stage="Qualified",
        value=20000,
        probability=30,
    )
    _insert_deal(
        name="P1",
        organization_id=org_id,
        stage="Proposal",
        value=30000,
        probability=50,
    )
    _insert_deal(
        name="Neg1",
        organization_id=org_id,
        stage="Negotiation",
        value=40000,
        probability=70,
    )
    _insert_deal(
        name="Won out",
        organization_id=org_id,
        stage="Won",
        value=50000,
        probability=100,
        close_date=date(2026, 6, 1),
    )

    body = client.get("/api/dashboard").json()
    funnel = {row["stage"]: row for row in body["funnel"]}
    assert list(row["stage"] for row in body["funnel"]) == [
        "New",
        "Qualified",
        "Proposal",
        "Negotiation",
    ]
    assert funnel["New"] == {
        "stage": "New",
        "value": 10000,
        "count": 1,
        "expected_revenue": expected_revenue(10000, 10),
    }
    assert funnel["Qualified"]["value"] == 20000
    assert funnel["Proposal"]["expected_revenue"] == expected_revenue(30000, 50)
    assert funnel["Negotiation"]["count"] == 1
    assert "Won" not in funnel
    assert "Lost" not in funnel


def test_follow_ups_are_overdue_then_the_next_14_days(client: TestClient) -> None:
    org_id = _insert_org()
    contact_id = _insert_contact(organization_id=org_id)
    today = "2026-06-15"

    overdue = client.post(
        "/api/activities",
        json={
            "type": "Note",
            "description": "Overdue chase",
            "occurred_at": "2026-06-10T12:00:00+00:00",
            "follow_up_date": "2026-06-10",
            "contact_id": contact_id,
        },
    )
    assert overdue.status_code == 200
    overdue_id = overdue.json()["id"]

    due_today = client.post(
        "/api/activities",
        json={
            "type": "Call",
            "description": "Due today",
            "occurred_at": "2026-06-15T09:00:00+00:00",
            "follow_up_date": today,
            "contact_id": contact_id,
        },
    )
    assert due_today.status_code == 200
    today_id = due_today.json()["id"]

    day_14 = client.post(
        "/api/activities",
        json={
            "type": "Email",
            "description": "Day fourteen",
            "occurred_at": "2026-06-15T10:00:00+00:00",
            "follow_up_date": "2026-06-29",
            "contact_id": contact_id,
        },
    )
    assert day_14.status_code == 200
    day_14_id = day_14.json()["id"]

    day_15 = client.post(
        "/api/activities",
        json={
            "type": "Note",
            "description": "Day fifteen out",
            "occurred_at": "2026-06-15T11:00:00+00:00",
            "follow_up_date": "2026-06-30",
            "contact_id": contact_id,
        },
    )
    assert day_15.status_code == 200
    day_15_id = day_15.json()["id"]

    done = client.post(
        "/api/activities",
        json={
            "type": "Note",
            "description": "Already done",
            "occurred_at": "2026-06-01T12:00:00+00:00",
            "follow_up_date": "2026-06-05",
            "follow_up_done": True,
            "contact_id": contact_id,
        },
    )
    assert done.status_code == 200
    done_id = done.json()["id"]

    follow_ups = client.get("/api/dashboard").json()["follow_ups"]
    ids = [item["id"] for item in follow_ups]

    assert overdue_id in ids
    assert today_id in ids
    assert day_14_id in ids
    assert day_15_id not in ids
    assert done_id not in ids

    # Overdue first, then upcoming; today is not overdue.
    assert ids.index(overdue_id) < ids.index(today_id)
    today_item = next(item for item in follow_ups if item["id"] == today_id)
    assert today_item["overdue"] is False
    assert today_item["due_today"] is True
    overdue_item = next(item for item in follow_ups if item["id"] == overdue_id)
    assert overdue_item["overdue"] is True


def test_recent_activity_is_the_ten_newest(client: TestClient) -> None:
    org_id = _insert_org()
    contact_id = _insert_contact(organization_id=org_id)
    deal_id = _insert_deal(
        name="Timeline deal",
        organization_id=org_id,
        stage="New",
        value=1000,
        probability=10,
        main_contact_id=contact_id,
    )

    base = datetime(2026, 6, 1, 12, 0, tzinfo=timezone.utc)
    created_ids: list[int] = []
    for i in range(12):
        res = client.post(
            "/api/activities",
            json={
                "type": "Note",
                "description": f"Activity {i}",
                "occurred_at": (base + timedelta(hours=i)).isoformat(),
                "contact_id": contact_id,
            },
        )
        assert res.status_code == 200
        created_ids.append(res.json()["id"])

    # One stage change via move
    moved = client.post(
        f"/api/deals/{deal_id}/move",
        json={"stage": "Qualified", "index": 0},
    )
    assert moved.status_code == 200

    recent = client.get("/api/dashboard").json()["recent_activity"]
    assert len(recent) == 10

    # Newest first: the stage change should be among the newest entries.
    kinds = [entry["kind"] for entry in recent]
    assert "stage_change" in kinds
    assert "activity" in kinds

    # The two oldest activities are outside the top 10 once stage change is included
    # (12 activities + 1 stage change → 13 total; keep 10).
    recent_activity_ids = {
        entry["id"] for entry in recent if entry["kind"] == "activity"
    }
    assert created_ids[0] not in recent_activity_ids
    assert created_ids[1] not in recent_activity_ids


def test_marking_won_changes_the_figures(client: TestClient) -> None:
    org_id = _insert_org()
    contact_id = _insert_contact(
        name="Win Contact", organization_id=org_id, status="Qualified"
    )
    deal_id = _insert_deal(
        name="About to win",
        organization_id=org_id,
        stage="Negotiation",
        value=25000,
        probability=70,
        main_contact_id=contact_id,
    )

    before = client.get("/api/dashboard").json()
    assert before["open_pipeline_value"] == 25000
    assert before["open_count"] == 1
    june_before = next(
        row for row in before["revenue_by_month"] if row["month"] == "2026-06"
    )
    assert june_before["value"] == 0

    moved = client.post(
        f"/api/deals/{deal_id}/move",
        json={"stage": "Won", "index": 0},
    )
    assert moved.status_code == 200

    after = client.get("/api/dashboard").json()
    assert after["open_pipeline_value"] == 0
    assert after["open_count"] == 0
    assert after["revenue_won"] == before["revenue_won"] + 25000
    assert after["deals_won"] == before["deals_won"] + 1
    june_after = next(
        row for row in after["revenue_by_month"] if row["month"] == "2026-06"
    )
    assert june_after["value"] == 25000
    assert june_after["value"] > june_before["value"]


def test_a_new_follow_up_appears(client: TestClient) -> None:
    org_id = _insert_org()
    contact_id = _insert_contact(organization_id=org_id)

    before = client.get("/api/dashboard").json()["follow_ups"]
    before_ids = {item["id"] for item in before}

    created = client.post(
        "/api/activities",
        json={
            "type": "Call",
            "description": "Brand new follow-up",
            "occurred_at": "2026-06-15T14:00:00+00:00",
            "follow_up_date": "2026-06-20",
            "contact_id": contact_id,
        },
    )
    assert created.status_code == 200
    new_id = created.json()["id"]

    after = client.get("/api/dashboard").json()["follow_ups"]
    after_ids = {item["id"] for item in after}
    assert new_id not in before_ids
    assert new_id in after_ids
    item = next(row for row in after if row["id"] == new_id)
    assert item["description"] == "Brand new follow-up"
    assert item["follow_up_done"] is False
