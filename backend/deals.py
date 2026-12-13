"""Deal business rules: create, update, list, move, delete preview, delete."""

from __future__ import annotations

from datetime import date, datetime, timezone
from typing import Any

from sqlalchemy import func, select, update
from sqlalchemy.engine import Connection, Engine

from backend.clock import today
from backend.schema import activities, contacts, deals, organizations, stage_changes
from backend.stages import (
    OPEN_STAGES,
    STAGES,
    apply_closed_stage_rules,
    change_stage,
    days_late,
    expected_revenue,
    probability_set_by_hand,
    usual_probability,
)


class DealError(Exception):
    """Field validation failure; ``fields`` maps field name to message."""

    def __init__(self, fields: dict[str, str]) -> None:
        self.fields = fields
        super().__init__(fields)


class DealNotFound(Exception):
    pass


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _row_to_dict(row) -> dict:  # noqa: ANN001
    return dict(row._mapping)


def _require_name(name: str | None) -> str:
    if name is None or not str(name).strip():
        raise DealError({"name": "Name is required"})
    return str(name).strip()


def _require_stage(stage: str | None) -> str:
    if stage is None or not str(stage).strip():
        raise DealError({"stage": "Stage is required"})
    clean = str(stage).strip()
    if clean not in STAGES:
        raise DealError({"stage": "Stage is invalid"})
    return clean


def _require_value(value: Any) -> int:
    if value is None:
        raise DealError({"value": "Value is required"})
    if isinstance(value, bool) or not isinstance(value, int):
        raise DealError({"value": "Value must be a whole number of dollars"})
    if value < 0:
        raise DealError({"value": "Value must be zero or more"})
    return value


def _normalize_probability(probability: Any, *, required: bool = False) -> int | None:
    if probability is None:
        if required:
            raise DealError({"probability": "Probability is required"})
        return None
    if isinstance(probability, bool) or not isinstance(probability, int):
        raise DealError({"probability": "Probability must be a whole percent"})
    if probability < 0 or probability > 100:
        raise DealError({"probability": "Probability must be between 0 and 100"})
    return probability


def _normalize_close_date(close_date: Any) -> date | None:
    if close_date is None or close_date == "":
        return None
    if isinstance(close_date, date) and not isinstance(close_date, datetime):
        return close_date
    if isinstance(close_date, str):
        try:
            return date.fromisoformat(close_date)
        except ValueError as exc:
            raise DealError({"close_date": "Close date must be YYYY-MM-DD"}) from exc
    raise DealError({"close_date": "Close date must be YYYY-MM-DD"})


def _organization_exists(conn: Connection, organization_id: int) -> bool:
    return (
        conn.execute(
            select(func.count())
            .select_from(organizations)
            .where(organizations.c.id == organization_id)
        ).scalar_one()
        > 0
    )


def _contact_exists(conn: Connection, contact_id: int) -> bool:
    return (
        conn.execute(
            select(func.count())
            .select_from(contacts)
            .where(contacts.c.id == contact_id)
        ).scalar_one()
        > 0
    )


def _require_organization_id(conn: Connection, organization_id: Any) -> int:
    if organization_id is None or organization_id == "":
        raise DealError({"organization_id": "Organization is required"})
    if isinstance(organization_id, bool) or not isinstance(organization_id, int):
        raise DealError({"organization_id": "Organization is invalid"})
    if not _organization_exists(conn, organization_id):
        raise DealError({"organization_id": "Organization not found"})
    return organization_id


def _normalize_main_contact_id(conn: Connection, main_contact_id: Any) -> int | None:
    if main_contact_id is None or main_contact_id == "":
        return None
    if isinstance(main_contact_id, bool) or not isinstance(main_contact_id, int):
        raise DealError({"main_contact_id": "Main contact is invalid"})
    if not _contact_exists(conn, main_contact_id):
        raise DealError({"main_contact_id": "Main contact not found"})
    return main_contact_id


def _get_or_raise(conn: Connection, deal_id: int) -> dict:
    row = conn.execute(select(deals).where(deals.c.id == deal_id)).first()
    if row is None:
        raise DealNotFound()
    return _row_to_dict(row)


def _enrich(conn: Connection, item: dict, *, as_of: date | None = None) -> dict:
    """Add expected_revenue, days_late, probability_set_by_hand, org/contact names."""
    day = as_of or today()
    org_name = None
    if item.get("organization_id") is not None:
        org_row = conn.execute(
            select(organizations.c.name).where(
                organizations.c.id == item["organization_id"]
            )
        ).first()
        if org_row is not None:
            org_name = org_row[0]
    contact_name = None
    if item.get("main_contact_id") is not None:
        contact_row = conn.execute(
            select(contacts.c.name).where(contacts.c.id == item["main_contact_id"])
        ).first()
        if contact_row is not None:
            contact_name = contact_row[0]
    stage = item["stage"]
    probability = int(item["probability"])
    value = int(item["value"])
    close = item.get("close_date")
    return {
        **item,
        "organization_name": org_name,
        "main_contact_name": contact_name,
        "expected_revenue": expected_revenue(value, probability),
        "days_late": days_late(close, day, stage),
        "probability_set_by_hand": probability_set_by_hand(stage, probability),
    }


def _shift_positions_down(conn: Connection, stage: str) -> None:
    """Increment position of every deal in ``stage`` so a new card can sit at 0."""
    conn.execute(
        update(deals)
        .where(deals.c.stage == stage)
        .values(position=deals.c.position + 1, updated_at=_now())
    )


def _rewrite_column_positions(conn: Connection, stage: str, ordered_ids: list[int]) -> None:
    now = _now()
    for index, deal_id in enumerate(ordered_ids):
        conn.execute(
            deals.update()
            .where(deals.c.id == deal_id)
            .values(position=index, updated_at=now)
        )


def _column_ids(conn: Connection, stage: str, *, exclude_id: int | None = None) -> list[int]:
    query = (
        select(deals.c.id)
        .where(deals.c.stage == stage)
        .order_by(deals.c.position, deals.c.id)
    )
    if exclude_id is not None:
        query = query.where(deals.c.id != exclude_id)
    return [int(r[0]) for r in conn.execute(query).all()]


def _pipeline_snapshot(conn: Connection) -> dict:
    as_of = today()
    rows = [_enrich(conn, _row_to_dict(r), as_of=as_of) for r in conn.execute(select(deals)).all()]
    open_deals = [d for d in rows if d["stage"] in OPEN_STAGES]
    columns: dict[str, dict[str, int]] = {}
    for stage in STAGES:
        stage_deals = [d for d in rows if d["stage"] == stage]
        columns[stage] = {
            "value": sum(int(d["value"]) for d in stage_deals),
            "expected_revenue": sum(int(d["expected_revenue"]) for d in stage_deals),
        }
    return {
        "open_pipeline_value": sum(int(d["value"]) for d in open_deals),
        "open_pipeline_expected": sum(int(d["expected_revenue"]) for d in open_deals),
        "open_count": len(open_deals),
        "late_count": sum(1 for d in open_deals if d["days_late"] is not None),
        "columns": columns,
    }


def create_deal(
    engine: Engine,
    *,
    name: str | None,
    organization_id: Any = None,
    main_contact_id: Any = None,
    stage: str | None = None,
    value: Any = None,
    probability: Any = None,
    close_date: Any = None,
) -> dict:
    clean_name = _require_name(name)
    clean_stage = "New" if stage is None else _require_stage(stage)
    clean_value = _require_value(value)
    clean_close = _normalize_close_date(close_date)
    override = _normalize_probability(probability)

    if clean_stage in ("Won", "Lost"):
        # Fixed probabilities; ignore override. Close date / contact rules below.
        clean_probability = usual_probability(clean_stage)
    elif override is not None:
        clean_probability = override
    else:
        clean_probability = usual_probability(clean_stage)

    now = _now()
    with engine.begin() as conn:
        clean_org_id = _require_organization_id(conn, organization_id)
        clean_contact_id = _normalize_main_contact_id(conn, main_contact_id)
        if clean_stage in ("Won", "Lost"):
            # Same win/loss side effects as change_stage; no stage_changes row.
            closed = apply_closed_stage_rules(
                conn,
                stage=clean_stage,
                main_contact_id=clean_contact_id,
            )
            clean_probability = closed["probability"]
            clean_close = closed["close_date"]
        _shift_positions_down(conn, clean_stage)
        result = conn.execute(
            deals.insert().values(
                name=clean_name,
                organization_id=clean_org_id,
                main_contact_id=clean_contact_id,
                stage=clean_stage,
                value=clean_value,
                probability=clean_probability,
                close_date=clean_close,
                position=0,
                created_at=now,
                updated_at=now,
            )
        )
        deal_id = int(result.inserted_primary_key[0])
        return get_deal(engine, deal_id, conn=conn)


def update_deal(
    engine: Engine,
    deal_id: int,
    *,
    name: str | None = None,
    organization_id: Any = ...,
    main_contact_id: Any = ...,
    stage: str | None = None,
    value: Any = None,
    probability: Any = ...,
    close_date: Any = ...,
) -> dict:
    with engine.begin() as conn:
        current = _get_or_raise(conn, deal_id)
        values: dict = {"updated_at": _now()}
        stage_result: dict | None = None

        if name is not None:
            values["name"] = _require_name(name)
        if value is not None:
            values["value"] = _require_value(value)
        if close_date is not ...:
            values["close_date"] = _normalize_close_date(close_date)
        if main_contact_id is not ...:
            values["main_contact_id"] = _normalize_main_contact_id(
                conn, main_contact_id
            )

        # Organization: required after apply; orphans must set one on next save.
        if organization_id is not ...:
            if organization_id is None or organization_id == "":
                raise DealError({"organization_id": "Organization is required"})
            values["organization_id"] = _require_organization_id(conn, organization_id)

        new_stage = _require_stage(stage) if stage is not None else None
        override = (
            _normalize_probability(probability) if probability is not ... else None
        )

        if new_stage is not None and new_stage != current["stage"]:
            # Apply non-stage fields first, then change_stage (sole stage writer).
            if values:
                conn.execute(
                    deals.update().where(deals.c.id == deal_id).values(**values)
                )
            stage_result = change_stage(
                conn,
                deal_id,
                new_stage,
                probability_override=override if new_stage in OPEN_STAGES else None,
            )
            # Move to top of destination column.
            others = _column_ids(conn, new_stage, exclude_id=deal_id)
            _rewrite_column_positions(conn, new_stage, [deal_id, *others])
            old_ids = _column_ids(conn, current["stage"], exclude_id=deal_id)
            _rewrite_column_positions(conn, current["stage"], old_ids)
        else:
            # Same stage (or stage omitted): probability may be set by hand on open.
            if probability is not ...:
                if current["stage"] in ("Won", "Lost"):
                    # Keep fixed probability; ignore override.
                    pass
                else:
                    if override is None:
                        raise DealError({"probability": "Probability is required"})
                    values["probability"] = override
            if values:
                conn.execute(
                    deals.update().where(deals.c.id == deal_id).values(**values)
                )

        # After any save, organization must be present (orphan rule).
        refreshed = _get_or_raise(conn, deal_id)
        if refreshed["organization_id"] is None:
            raise DealError({"organization_id": "Organization is required"})

        result = get_deal(engine, deal_id, conn=conn)
        if stage_result is not None:
            result["_stage_change"] = stage_result
        return result


def list_deals(engine: Engine) -> list[dict]:
    org_name = organizations.c.name.label("organization_name")
    contact_name = contacts.c.name.label("main_contact_name")
    query = (
        select(deals, org_name, contact_name)
        .select_from(
            deals.outerjoin(
                organizations, deals.c.organization_id == organizations.c.id
            ).outerjoin(contacts, deals.c.main_contact_id == contacts.c.id)
        )
        .order_by(deals.c.id)
    )
    as_of = today()
    with engine.connect() as conn:
        rows = conn.execute(query).all()
        result: list[dict] = []
        for row in rows:
            item = _row_to_dict(row)
            stage = item["stage"]
            probability = int(item["probability"])
            value = int(item["value"])
            item["expected_revenue"] = expected_revenue(value, probability)
            item["days_late"] = days_late(item.get("close_date"), as_of, stage)
            item["probability_set_by_hand"] = probability_set_by_hand(
                stage, probability
            )
            result.append(item)
        return result


def get_deal(
    engine: Engine,
    deal_id: int,
    *,
    conn: Connection | None = None,
) -> dict:
    def _load(active: Connection) -> dict:
        row = active.execute(
            select(
                deals,
                organizations.c.name.label("organization_name"),
                contacts.c.name.label("main_contact_name"),
            )
            .select_from(
                deals.outerjoin(
                    organizations, deals.c.organization_id == organizations.c.id
                ).outerjoin(contacts, deals.c.main_contact_id == contacts.c.id)
            )
            .where(deals.c.id == deal_id)
        ).first()
        if row is None:
            raise DealNotFound()
        item = _row_to_dict(row)
        stage = item["stage"]
        probability = int(item["probability"])
        value = int(item["value"])
        item["expected_revenue"] = expected_revenue(value, probability)
        item["days_late"] = days_late(item.get("close_date"), today(), stage)
        item["probability_set_by_hand"] = probability_set_by_hand(stage, probability)
        return item

    if conn is not None:
        return _load(conn)
    with engine.connect() as connection:
        return _load(connection)


def move_deal(engine: Engine, deal_id: int, *, stage: str, index: int) -> dict:
    clean_stage = _require_stage(stage)
    if isinstance(index, bool) or not isinstance(index, int) or index < 0:
        raise DealError({"index": "Index must be a non-negative whole number"})

    with engine.begin() as conn:
        current = _get_or_raise(conn, deal_id)
        old_stage = current["stage"]
        notice = {
            "marked": None,
            "close_date": current["close_date"],
            "contact_became_customer": False,
            "contact_name": None,
        }

        if clean_stage != old_stage:
            notice = change_stage(conn, deal_id, clean_stage, probability_override=None)
            # Build destination order with deal at index.
            dest = _column_ids(conn, clean_stage, exclude_id=deal_id)
            insert_at = min(index, len(dest))
            dest.insert(insert_at, deal_id)
            _rewrite_column_positions(conn, clean_stage, dest)
            source = _column_ids(conn, old_stage, exclude_id=deal_id)
            _rewrite_column_positions(conn, old_stage, source)
        else:
            # Reorder inside the same column; do not call change_stage.
            others = _column_ids(conn, clean_stage, exclude_id=deal_id)
            insert_at = min(index, len(others))
            others.insert(insert_at, deal_id)
            _rewrite_column_positions(conn, clean_stage, others)

        deal = get_deal(engine, deal_id, conn=conn)
        snapshot = _pipeline_snapshot(conn)
        return {
            "deal": deal,
            **snapshot,
            "marked": notice["marked"],
            "close_date": notice["close_date"],
            "contact_became_customer": notice["contact_became_customer"],
            "contact_name": notice["contact_name"],
        }


def delete_preview(engine: Engine, deal_id: int) -> dict:
    with engine.connect() as conn:
        _get_or_raise(conn, deal_id)
        activity_count = conn.execute(
            select(func.count())
            .select_from(activities)
            .where(activities.c.deal_id == deal_id)
        ).scalar_one()
        stage_change_count = conn.execute(
            select(func.count())
            .select_from(stage_changes)
            .where(stage_changes.c.deal_id == deal_id)
        ).scalar_one()
        return {
            "activity_count": int(activity_count),
            "stage_change_count": int(stage_change_count),
        }


def delete_deal(engine: Engine, deal_id: int) -> dict:
    """Remove activities and stage changes for the deal; keep org and contact."""
    with engine.begin() as conn:
        current = _get_or_raise(conn, deal_id)
        activity_count = conn.execute(
            select(func.count())
            .select_from(activities)
            .where(activities.c.deal_id == deal_id)
        ).scalar_one()
        stage_change_count = conn.execute(
            select(func.count())
            .select_from(stage_changes)
            .where(stage_changes.c.deal_id == deal_id)
        ).scalar_one()
        preview = {
            "activity_count": int(activity_count),
            "stage_change_count": int(stage_change_count),
        }
        conn.execute(activities.delete().where(activities.c.deal_id == deal_id))
        conn.execute(stage_changes.delete().where(stage_changes.c.deal_id == deal_id))
        conn.execute(deals.delete().where(deals.c.id == deal_id))
        # Compact remaining positions in that column.
        remaining = _column_ids(conn, current["stage"])
        _rewrite_column_positions(conn, current["stage"], remaining)
        return preview
