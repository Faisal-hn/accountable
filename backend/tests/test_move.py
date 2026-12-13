"""Deal move: cross-column stage change, same-column reorder, insert at ends."""

from __future__ import annotations

from datetime import datetime, timezone

from fastapi.testclient import TestClient
from sqlalchemy import func, select

from backend.db import get_engine
from backend.schema import organizations, stage_changes


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _insert_org(name: str = "Move Co") -> int:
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


def _create_deal(
    client: TestClient,
    org_id: int,
    *,
    name: str,
    stage: str = "New",
    value: int = 1000,
) -> dict:
    response = client.post(
        "/api/deals",
        json={
            "name": name,
            "organization_id": org_id,
            "stage": stage,
            "value": value,
        },
    )
    assert response.status_code == 200
    return response.json()


def _positions(client: TestClient, stage: str) -> list[tuple[str, int]]:
    rows = client.get("/api/deals").json()
    in_stage = [r for r in rows if r["stage"] == stage]
    in_stage.sort(key=lambda r: r["position"])
    return [(r["name"], r["position"]) for r in in_stage]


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


def test_move_to_another_stage_writes_one_stage_change(client: TestClient) -> None:
    org_id = _insert_org()
    deal = _create_deal(client, org_id, name="Cross column")
    assert _stage_change_count(deal["id"]) == 0

    moved = client.post(
        f"/api/deals/{deal['id']}/move",
        json={"stage": "Qualified", "index": 0},
    )
    assert moved.status_code == 200
    body = moved.json()
    assert body["deal"]["stage"] == "Qualified"
    assert body["deal"]["probability"] == 30
    assert body["deal"]["position"] == 0
    assert _stage_change_count(deal["id"]) == 1


def test_reorder_inside_a_column_does_not_change_stage(client: TestClient) -> None:
    org_id = _insert_org()
    # Each create inserts at top, so final New order top→bottom: C, B, A
    a = _create_deal(client, org_id, name="A")
    b = _create_deal(client, org_id, name="B")
    c = _create_deal(client, org_id, name="C")
    assert _positions(client, "New") == [("C", 0), ("B", 1), ("A", 2)]

    # Move C (top) to index 2 (bottom)
    response = client.post(
        f"/api/deals/{c['id']}/move",
        json={"stage": "New", "index": 2},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["deal"]["stage"] == "New"
    assert body["deal"]["probability"] == 10
    assert _stage_change_count(c["id"]) == 0
    assert _positions(client, "New") == [("B", 0), ("A", 1), ("C", 2)]


def test_drop_at_the_top_and_the_bottom(client: TestClient) -> None:
    org_id = _insert_org()
    a = _create_deal(client, org_id, name="Alpha", stage="Proposal")
    b = _create_deal(client, org_id, name="Beta", stage="Proposal")
    c = _create_deal(client, org_id, name="Gamma", stage="Proposal")
    # Top is Gamma (newest), then Beta, Alpha
    assert _positions(client, "Proposal")[0][0] == "Gamma"

    # Drop Alpha to the top
    top = client.post(
        f"/api/deals/{a['id']}/move",
        json={"stage": "Proposal", "index": 0},
    )
    assert top.status_code == 200
    assert top.json()["deal"]["position"] == 0
    assert _positions(client, "Proposal")[0] == ("Alpha", 0)

    # Drop Alpha to the bottom (last index)
    bottom = client.post(
        f"/api/deals/{a['id']}/move",
        json={"stage": "Proposal", "index": 2},
    )
    assert bottom.status_code == 200
    positions = _positions(client, "Proposal")
    assert positions[-1] == ("Alpha", 2)
    assert [p for _, p in positions] == [0, 1, 2]

    # Fresh read still sticks
    fresh = client.get(f"/api/deals/{a['id']}").json()
    assert fresh["position"] == 2
    assert fresh["stage"] == "Proposal"


def test_new_deal_is_inserted_at_the_top(client: TestClient) -> None:
    org_id = _insert_org()
    _create_deal(client, org_id, name="Older", stage="Negotiation")
    newer = _create_deal(client, org_id, name="Newer", stage="Negotiation")
    assert newer["position"] == 0
    assert _positions(client, "Negotiation") == [("Newer", 0), ("Older", 1)]
