from __future__ import annotations

from collections import Counter
from datetime import date, timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select, update

from backend.db import get_engine, reset_engine
from backend.schema import (
    activities,
    contacts,
    create_tables,
    deals,
    organizations,
    stage_changes,
)
from backend.seed import STAGE_COUNTS, insert_sample_data, seed_database
from backend.stages import OPEN_STAGES, USUAL_PROBABILITY


def _counts(conn) -> dict[str, int]:  # noqa: ANN001
    return {
        "organizations": conn.execute(
            select(func.count()).select_from(organizations)
        ).scalar_one(),
        "contacts": conn.execute(select(func.count()).select_from(contacts)).scalar_one(),
        "deals": conn.execute(select(func.count()).select_from(deals)).scalar_one(),
        "activities": conn.execute(
            select(func.count()).select_from(activities)
        ).scalar_one(),
    }


def test_empty_database_seeds_itself(seeded_client: TestClient) -> None:
    engine = get_engine()
    with engine.connect() as conn:
        counts = _counts(conn)
    assert counts == {
        "organizations": 12,
        "contacts": 28,
        "deals": 32,
        "activities": 80,
    }


def test_same_day_is_identical(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("ACCOUNTABLE_TODAY", "2026-06-15")
    monkeypatch.setenv("ACCOUNTABLE_SEED", "0")

    def snapshot(db_file: Path) -> list[tuple]:
        monkeypatch.setenv("ACCOUNTABLE_DB", str(db_file))
        reset_engine()
        engine = get_engine()
        create_tables(engine)
        with engine.begin() as conn:
            insert_sample_data(conn, date(2026, 6, 15))
        with engine.connect() as conn:
            org_names = list(
                conn.execute(select(organizations.c.name).order_by(organizations.c.id)).scalars()
            )
            contact_names = list(
                conn.execute(select(contacts.c.name).order_by(contacts.c.id)).scalars()
            )
            deal_rows = list(
                conn.execute(
                    select(
                        deals.c.name,
                        deals.c.stage,
                        deals.c.close_date,
                        deals.c.probability,
                    ).order_by(deals.c.id)
                ).all()
            )
            activity_rows = list(
                conn.execute(
                    select(
                        activities.c.description,
                        activities.c.follow_up_date,
                        activities.c.occurred_at,
                    ).order_by(activities.c.id)
                ).all()
            )
        reset_engine()
        return [org_names, contact_names, deal_rows, activity_rows]

    first = snapshot(tmp_path / "a.db")
    second = snapshot(tmp_path / "b.db")
    assert first == second


def test_seed_covers_every_status_and_stage(seeded_client: TestClient) -> None:
    engine = get_engine()
    with engine.connect() as conn:
        statuses = set(conn.execute(select(contacts.c.status)).scalars())
        assert statuses == {"Lead", "Qualified", "Customer"}

        no_org = conn.execute(
            select(func.count())
            .select_from(contacts)
            .where(contacts.c.organization_id.is_(None))
        ).scalar_one()
        assert no_org >= 3

        stage_counter = Counter(conn.execute(select(deals.c.stage)).scalars())
        assert dict(stage_counter) == STAGE_COUNTS

        no_main = conn.execute(
            select(func.count())
            .select_from(deals)
            .where(deals.c.main_contact_id.is_(None))
        ).scalar_one()
        assert no_main >= 2


def test_won_deals_span_the_year(seeded_client: TestClient) -> None:
    as_of = date(2026, 6, 15)
    engine = get_engine()
    with engine.connect() as conn:
        won = conn.execute(
            select(deals.c.close_date, deals.c.main_contact_id).where(deals.c.stage == "Won")
        ).all()
        assert len(won) == 12

        months: set[tuple[int, int]] = set()
        for close_date, main_contact_id in won:
            assert close_date is not None
            assert main_contact_id is not None
            months.add((close_date.year, close_date.month))
            status = conn.execute(
                select(contacts.c.status).where(contacts.c.id == main_contact_id)
            ).scalar_one()
            assert status == "Customer"

        # Last 12 calendar months including current
        trailing: set[tuple[int, int]] = set()
        y, m = as_of.year, as_of.month
        for _ in range(12):
            trailing.add((y, m))
            m -= 1
            if m == 0:
                m = 12
                y -= 1

        covered = months & trailing
        assert (as_of.year, as_of.month) in covered
        assert len(covered) >= 10


def test_late_hand_set_and_undated(seeded_client: TestClient) -> None:
    as_of = date(2026, 6, 15)
    engine = get_engine()
    with engine.connect() as conn:
        open_deals = conn.execute(
            select(
                deals.c.stage,
                deals.c.close_date,
                deals.c.probability,
            ).where(deals.c.stage.in_(OPEN_STAGES))
        ).all()

        late = [
            d
            for d in open_deals
            if d.close_date is not None and d.close_date < as_of
        ]
        undated = [d for d in open_deals if d.close_date is None]
        hand_set = [
            d
            for d in open_deals
            if d.probability != USUAL_PROBABILITY[d.stage]
        ]
        assert len(late) >= 3
        assert len(undated) >= 2
        assert len(hand_set) >= 2


def test_stage_chains(seeded_client: TestClient) -> None:
    engine = get_engine()
    with engine.connect() as conn:
        deal_rows = conn.execute(select(deals.c.id, deals.c.stage)).all()
        for deal_id, stage in deal_rows:
            changes = conn.execute(
                select(stage_changes.c.from_stage, stage_changes.c.to_stage)
                .where(stage_changes.c.deal_id == deal_id)
                .order_by(stage_changes.c.id)
            ).all()
            if stage == "New":
                assert changes == []
                continue
            assert changes[0].from_stage == "New"
            assert changes[-1].to_stage == stage
            for prev, nxt in zip(changes, changes[1:]):
                assert prev.to_stage == nxt.from_stage


def test_follow_up_buckets(seeded_client: TestClient) -> None:
    as_of = date(2026, 6, 15)
    engine = get_engine()
    with engine.connect() as conn:
        rows = conn.execute(
            select(
                activities.c.follow_up_date,
                activities.c.follow_up_done,
            ).where(activities.c.follow_up_date.is_not(None))
        ).all()

        overdue = [
            r
            for r in rows
            if not r.follow_up_done and r.follow_up_date < as_of
        ]
        due_today = [
            r
            for r in rows
            if not r.follow_up_done and r.follow_up_date == as_of
        ]
        upcoming = [
            r
            for r in rows
            if not r.follow_up_done
            and as_of < r.follow_up_date <= as_of + timedelta(days=14)
        ]
        done = [r for r in rows if r.follow_up_done]

        assert len(overdue) >= 2
        assert len(due_today) == 1
        assert len(upcoming) >= 2
        assert len(done) >= 2


def test_seed_command_replaces_rows(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    db_path = tmp_path / "replace.db"
    monkeypatch.setenv("ACCOUNTABLE_DB", str(db_path))
    monkeypatch.setenv("ACCOUNTABLE_TODAY", "2026-06-15")
    monkeypatch.setenv("ACCOUNTABLE_SEED", "0")
    reset_engine()

    seed_database(replace=True)
    engine = get_engine()
    with engine.begin() as conn:
        first_name = conn.execute(
            select(organizations.c.name).order_by(organizations.c.id).limit(1)
        ).scalar_one()
        conn.execute(
            update(organizations)
            .where(organizations.c.name == first_name)
            .values(name="EDITED ORG")
        )

    with engine.connect() as conn:
        assert (
            conn.execute(
                select(func.count())
                .select_from(organizations)
                .where(organizations.c.name == "EDITED ORG")
            ).scalar_one()
            == 1
        )

    seed_database(replace=True)
    with engine.connect() as conn:
        assert (
            conn.execute(
                select(func.count())
                .select_from(organizations)
                .where(organizations.c.name == "EDITED ORG")
            ).scalar_one()
            == 0
        )
        assert _counts(conn) == {
            "organizations": 12,
            "contacts": 28,
            "deals": 32,
            "activities": 80,
        }
