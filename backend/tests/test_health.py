from fastapi.testclient import TestClient


def test_health(client: TestClient) -> None:
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_meta_returns_stages_and_today(seeded_client: TestClient) -> None:
    response = seeded_client.get("/api/meta")
    assert response.status_code == 200
    body = response.json()
    assert body["today"] == "2026-06-15"
    assert [s["name"] for s in body["stages"]] == [
        "New",
        "Qualified",
        "Proposal",
        "Negotiation",
        "Won",
        "Lost",
    ]
    assert [s["probability"] for s in body["stages"]] == [10, 30, 50, 70, 100, 0]
