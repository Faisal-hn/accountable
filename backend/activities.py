"""Activity rules: create, update, delete, mark done, deal and contact timelines."""

from __future__ import annotations

from datetime import date, datetime, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.engine import Connection, Engine

from backend.clock import today
from backend.schema import activities, contacts, deals, stage_changes

ACTIVITY_TYPES = ("Note", "Call", "Email")
DEFAULT_TYPE = "Note"


class ActivityError(Exception):
    """Field validation failure; ``fields`` maps field name to message."""

    def __init__(self, fields: dict[str, str]) -> None:
        self.fields = fields
        super().__init__(fields)


class ActivityNotFound(Exception):
    pass


class ContactNotFound(Exception):
    pass


class DealNotFound(Exception):
    pass


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _row_to_dict(row) -> dict:  # noqa: ANN001
    return dict(row._mapping)


def _get_or_raise(conn: Connection, activity_id: int) -> dict:
    row = conn.execute(select(activities).where(activities.c.id == activity_id)).first()
    if row is None:
        raise ActivityNotFound()
    return _row_to_dict(row)


def _require_type(activity_type: str | None) -> str:
    if activity_type is None or not str(activity_type).strip():
        return DEFAULT_TYPE
    clean = str(activity_type).strip()
    if clean not in ACTIVITY_TYPES:
        raise ActivityError({"type": "Type must be Note, Call, or Email"})
    return clean


def _require_description(description: str | None) -> str:
    if description is None or not str(description).strip():
        raise ActivityError({"description": "Description is required"})
    return str(description).strip()


def _parse_occurred_at(value: Any) -> datetime:
    if value is None or value == "":
        raise ActivityError({"occurred_at": "When is required"})
    if isinstance(value, datetime):
        dt = value
    elif isinstance(value, str):
        raw = value.strip()
        if raw.endswith("Z"):
            raw = raw[:-1] + "+00:00"
        try:
            dt = datetime.fromisoformat(raw)
        except ValueError as exc:
            raise ActivityError({"occurred_at": "When must be a date and time"}) from exc
    else:
        raise ActivityError({"occurred_at": "When must be a date and time"})
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    else:
        dt = dt.astimezone(timezone.utc)
    return dt


def _parse_follow_up_date(value: Any) -> date | None:
    if value is None or value == "":
        return None
    if isinstance(value, date) and not isinstance(value, datetime):
        return value
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, str):
        try:
            return date.fromisoformat(value.strip()[:10])
        except ValueError as exc:
            raise ActivityError(
                {"follow_up_date": "Follow-up date must be YYYY-MM-DD"}
            ) from exc
    raise ActivityError({"follow_up_date": "Follow-up date must be YYYY-MM-DD"})


def _normalize_parents(
    conn: Connection,
    *,
    contact_id: int | None,
    deal_id: int | None,
) -> tuple[int | None, int | None]:
    has_contact = contact_id is not None
    has_deal = deal_id is not None
    if has_contact == has_deal:
        raise ActivityError(
            {
                "contact_id": "Activity needs exactly one of contact or deal",
                "deal_id": "Activity needs exactly one of contact or deal",
            }
        )
    if has_contact:
        if not isinstance(contact_id, int) or isinstance(contact_id, bool):
            raise ActivityError({"contact_id": "Contact is invalid"})
        exists = conn.execute(
            select(contacts.c.id).where(contacts.c.id == contact_id)
        ).first()
        if exists is None:
            raise ActivityError({"contact_id": "Contact not found"})
        return contact_id, None
    if not isinstance(deal_id, int) or isinstance(deal_id, bool):
        raise ActivityError({"deal_id": "Deal is invalid"})
    exists = conn.execute(select(deals.c.id).where(deals.c.id == deal_id)).first()
    if exists is None:
        raise ActivityError({"deal_id": "Deal not found"})
    return None, deal_id


def _serialize_activity(row: dict) -> dict:
    return {
        "id": row["id"],
        "type": row["type"],
        "description": row["description"],
        "occurred_at": row["occurred_at"],
        "follow_up_date": row["follow_up_date"],
        "follow_up_done": bool(row["follow_up_done"]),
        "contact_id": row["contact_id"],
        "deal_id": row["deal_id"],
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


def create_activity(
    engine: Engine,
    *,
    type: str | None = None,  # noqa: A002
    description: str | None = None,
    occurred_at: Any = None,
    follow_up_date: Any = None,
    follow_up_done: bool | None = None,
    contact_id: int | None = None,
    deal_id: int | None = None,
) -> dict:
    clean_type = _require_type(type)
    clean_description = _require_description(description)
    clean_occurred = _parse_occurred_at(occurred_at)
    clean_follow_up = _parse_follow_up_date(follow_up_date)
    if clean_follow_up is None:
        if follow_up_done is True:
            raise ActivityError({"follow_up_done": "Done requires a follow-up date"})
        done = False
    else:
        done = bool(follow_up_done) if follow_up_done is not None else False
    now = _now()
    with engine.begin() as conn:
        clean_contact_id, clean_deal_id = _normalize_parents(
            conn, contact_id=contact_id, deal_id=deal_id
        )
        result = conn.execute(
            activities.insert().values(
                type=clean_type,
                description=clean_description,
                occurred_at=clean_occurred,
                follow_up_date=clean_follow_up,
                follow_up_done=done,
                contact_id=clean_contact_id,
                deal_id=clean_deal_id,
                created_at=now,
                updated_at=now,
            )
        )
        activity_id = int(result.inserted_primary_key[0])
        return _serialize_activity(_get_or_raise(conn, activity_id))


def update_activity(
    engine: Engine,
    activity_id: int,
    **fields: Any,
) -> dict:
    with engine.begin() as conn:
        current = _get_or_raise(conn, activity_id)
        values: dict[str, Any] = {}

        if "type" in fields:
            values["type"] = _require_type(fields["type"])
        if "description" in fields:
            values["description"] = _require_description(fields["description"])
        if "occurred_at" in fields:
            values["occurred_at"] = _parse_occurred_at(fields["occurred_at"])

        if "contact_id" in fields or "deal_id" in fields:
            new_contact = fields["contact_id"] if "contact_id" in fields else current["contact_id"]
            new_deal = fields["deal_id"] if "deal_id" in fields else current["deal_id"]
            # Explicit nulls from JSON
            if "contact_id" in fields and fields["contact_id"] is None:
                new_contact = None
            if "deal_id" in fields and fields["deal_id"] is None:
                new_deal = None
            current_kind = "contact" if current["contact_id"] is not None else "deal"
            new_kind = (
                "contact"
                if new_contact is not None and new_deal is None
                else "deal"
                if new_deal is not None and new_contact is None
                else None
            )
            if new_kind is None or new_kind != current_kind:
                raise ActivityError(
                    {
                        "contact_id": "Cannot move activity to the other kind of record",
                        "deal_id": "Cannot move activity to the other kind of record",
                    }
                )
            # Same kind: may change to another contact/deal of the same kind
            if current_kind == "contact":
                if new_contact != current["contact_id"]:
                    _, _ = _normalize_parents(conn, contact_id=new_contact, deal_id=None)
                    values["contact_id"] = new_contact
                    values["deal_id"] = None
            else:
                if new_deal != current["deal_id"]:
                    _, _ = _normalize_parents(conn, contact_id=None, deal_id=new_deal)
                    values["contact_id"] = None
                    values["deal_id"] = new_deal

        follow_up = current["follow_up_date"]
        if "follow_up_date" in fields:
            follow_up = _parse_follow_up_date(fields["follow_up_date"])
            values["follow_up_date"] = follow_up

        done = bool(current["follow_up_done"])
        if "follow_up_done" in fields:
            done = bool(fields["follow_up_done"])

        if follow_up is None:
            if "follow_up_done" in fields and fields["follow_up_done"]:
                raise ActivityError(
                    {"follow_up_done": "Done requires a follow-up date"}
                )
            done = False

        if "follow_up_date" in fields or "follow_up_done" in fields:
            values["follow_up_done"] = done
            if "follow_up_date" in fields:
                values["follow_up_date"] = follow_up

        if not values:
            return _serialize_activity(current)

        values["updated_at"] = _now()
        conn.execute(
            activities.update().where(activities.c.id == activity_id).values(**values)
        )
        return _serialize_activity(_get_or_raise(conn, activity_id))


def delete_activity(engine: Engine, activity_id: int) -> dict:
    with engine.begin() as conn:
        current = _get_or_raise(conn, activity_id)
        conn.execute(activities.delete().where(activities.c.id == activity_id))
        return {
            "id": current["id"],
            "contact_id": current["contact_id"],
            "deal_id": current["deal_id"],
        }


def mark_follow_up_done(
    engine: Engine, activity_id: int, *, follow_up_done: bool
) -> dict:
    return update_activity(engine, activity_id, follow_up_done=follow_up_done)


def _stage_change_text(from_stage: str, to_stage: str) -> str:
    return f"Moved from {from_stage} to {to_stage}"


def _activity_timeline_entry(
    row: dict, *, deal_name: str | None = None
) -> dict:
    entry = {
        "kind": "activity",
        "id": row["id"],
        "type": row["type"],
        "description": row["description"],
        "at": row["occurred_at"],
        "follow_up_date": row["follow_up_date"],
        "follow_up_done": bool(row["follow_up_done"]),
        "contact_id": row["contact_id"],
        "deal_id": row["deal_id"],
        "deal_name": deal_name,
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }
    return entry


def _stage_change_timeline_entry(
    row: dict, *, deal_name: str | None = None
) -> dict:
    return {
        "kind": "stage_change",
        "id": row["id"],
        "type": "StageChange",
        "description": _stage_change_text(row["from_stage"], row["to_stage"]),
        "at": row["changed_at"],
        "from_stage": row["from_stage"],
        "to_stage": row["to_stage"],
        "deal_id": row["deal_id"],
        "deal_name": deal_name,
        "follow_up_date": None,
        "follow_up_done": False,
        "contact_id": None,
    }


def _sort_key(entry: dict) -> tuple[datetime, int]:
    at = entry["at"]
    if isinstance(at, datetime):
        if at.tzinfo is None:
            at = at.replace(tzinfo=timezone.utc)
    else:
        at = datetime.min.replace(tzinfo=timezone.utc)
    # Id breaks ties when occurred_at shares minute precision (datetime-local).
    return (at, int(entry.get("id") or 0))


def deal_timeline(engine: Engine, deal_id: int) -> list[dict]:
    with engine.connect() as conn:
        deal_row = conn.execute(select(deals).where(deals.c.id == deal_id)).first()
        if deal_row is None:
            raise DealNotFound()
        deal_name = deal_row._mapping["name"]
        activity_rows = conn.execute(
            select(activities).where(activities.c.deal_id == deal_id)
        ).fetchall()
        change_rows = conn.execute(
            select(stage_changes).where(stage_changes.c.deal_id == deal_id)
        ).fetchall()
    entries = [
        _activity_timeline_entry(_row_to_dict(row), deal_name=deal_name)
        for row in activity_rows
    ]
    entries.extend(
        _stage_change_timeline_entry(_row_to_dict(row), deal_name=deal_name)
        for row in change_rows
    )
    entries.sort(key=_sort_key, reverse=True)
    return entries


def contact_timeline(engine: Engine, contact_id: int) -> list[dict]:
    with engine.connect() as conn:
        contact_row = conn.execute(
            select(contacts).where(contacts.c.id == contact_id)
        ).first()
        if contact_row is None:
            raise ContactNotFound()

        own_activities = conn.execute(
            select(activities).where(activities.c.contact_id == contact_id)
        ).fetchall()

        deal_rows = conn.execute(
            select(deals).where(deals.c.main_contact_id == contact_id)
        ).fetchall()
        deal_ids = [int(row._mapping["id"]) for row in deal_rows]
        deal_names = {int(row._mapping["id"]): row._mapping["name"] for row in deal_rows}

        deal_activities: list = []
        deal_changes: list = []
        if deal_ids:
            deal_activities = conn.execute(
                select(activities).where(activities.c.deal_id.in_(deal_ids))
            ).fetchall()
            deal_changes = conn.execute(
                select(stage_changes).where(stage_changes.c.deal_id.in_(deal_ids))
            ).fetchall()

    entries = [_activity_timeline_entry(_row_to_dict(row)) for row in own_activities]
    for row in deal_activities:
        data = _row_to_dict(row)
        entries.append(
            _activity_timeline_entry(
                data, deal_name=deal_names.get(data["deal_id"])
            )
        )
    for row in deal_changes:
        data = _row_to_dict(row)
        entries.append(
            _stage_change_timeline_entry(
                data, deal_name=deal_names.get(data["deal_id"])
            )
        )
    entries.sort(key=_sort_key, reverse=True)
    return entries


def list_follow_ups(engine: Engine, *, within_days: int = 14) -> list[dict]:
    """Open follow-ups: overdue first, then due within the next ``within_days`` days."""
    as_of = today()
    with engine.connect() as conn:
        rows = conn.execute(
            select(activities).where(
                activities.c.follow_up_date.is_not(None),
                activities.c.follow_up_done.is_(False),
            )
        ).fetchall()
        deal_name_by_id: dict[int, str] = {}
        contact_name_by_id: dict[int, str] = {}
        for row in rows:
            data = _row_to_dict(row)
            if data["deal_id"] is not None and data["deal_id"] not in deal_name_by_id:
                deal = conn.execute(
                    select(deals.c.name).where(deals.c.id == data["deal_id"])
                ).first()
                if deal is not None:
                    deal_name_by_id[data["deal_id"]] = deal[0]
            if (
                data["contact_id"] is not None
                and data["contact_id"] not in contact_name_by_id
            ):
                contact = conn.execute(
                    select(contacts.c.name).where(contacts.c.id == data["contact_id"])
                ).first()
                if contact is not None:
                    contact_name_by_id[data["contact_id"]] = contact[0]

    overdue: list[dict] = []
    upcoming: list[dict] = []
    for row in rows:
        data = _row_to_dict(row)
        due = data["follow_up_date"]
        if isinstance(due, datetime):
            due = due.date()
        days = (due - as_of).days
        if days > within_days:
            continue
        item = {
            "id": data["id"],
            "description": data["description"],
            "follow_up_date": due,
            "follow_up_done": False,
            "contact_id": data["contact_id"],
            "deal_id": data["deal_id"],
            "contact_name": contact_name_by_id.get(data["contact_id"])
            if data["contact_id"]
            else None,
            "deal_name": deal_name_by_id.get(data["deal_id"])
            if data["deal_id"]
            else None,
            "overdue": days < 0,
            "due_today": days == 0,
        }
        if days < 0:
            overdue.append(item)
        else:
            upcoming.append(item)

    overdue.sort(key=lambda item: item["follow_up_date"])
    upcoming.sort(key=lambda item: item["follow_up_date"])
    return overdue + upcoming


def list_recent_activity(engine: Engine, *, limit: int = 10) -> list[dict]:
    """Newest activities and stage changes across the app."""
    with engine.connect() as conn:
        activity_rows = conn.execute(select(activities)).fetchall()
        change_rows = conn.execute(select(stage_changes)).fetchall()
        deal_names = {
            int(row._mapping["id"]): row._mapping["name"]
            for row in conn.execute(select(deals.c.id, deals.c.name)).fetchall()
        }
        contact_names = {
            int(row._mapping["id"]): row._mapping["name"]
            for row in conn.execute(select(contacts.c.id, contacts.c.name)).fetchall()
        }

    entries: list[dict] = []
    for row in activity_rows:
        data = _row_to_dict(row)
        entry = _activity_timeline_entry(
            data,
            deal_name=deal_names.get(data["deal_id"]) if data["deal_id"] else None,
        )
        entry["contact_name"] = (
            contact_names.get(data["contact_id"]) if data["contact_id"] else None
        )
        entries.append(entry)
    for row in change_rows:
        data = _row_to_dict(row)
        entries.append(
            _stage_change_timeline_entry(
                data, deal_name=deal_names.get(data["deal_id"])
            )
        )
    entries.sort(key=_sort_key, reverse=True)
    return entries[:limit]
