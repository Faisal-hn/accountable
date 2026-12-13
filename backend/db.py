"""SQLite engine and connections. Path is read when get_engine runs, not at import."""

from __future__ import annotations

import os
from pathlib import Path

from sqlalchemy import create_engine, event
from sqlalchemy.engine import Engine

_engine: Engine | None = None
_engine_path: str | None = None


def resolve_db_path() -> Path:
    raw = os.environ.get("ACCOUNTABLE_DB")
    if raw:
        return Path(raw)
    return Path("data") / "accountable.db"


def reset_engine() -> None:
    """Dispose the cached engine so the next get_engine() re-reads ACCOUNTABLE_DB."""
    global _engine, _engine_path
    if _engine is not None:
        _engine.dispose()
    _engine = None
    _engine_path = None


def get_engine() -> Engine:
    """Return the app engine, creating it from ACCOUNTABLE_DB (or the default path)."""
    global _engine, _engine_path

    path = resolve_db_path()
    path_key = str(path)

    if _engine is not None and _engine_path == path_key:
        return _engine

    if _engine is not None:
        _engine.dispose()

    path.parent.mkdir(parents=True, exist_ok=True)

    engine = create_engine(f"sqlite:///{path}", future=True)

    @event.listens_for(engine, "connect")
    def _set_sqlite_foreign_keys(dbapi_connection, _connection_record) -> None:  # noqa: ANN001
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    _engine = engine
    _engine_path = path_key
    return _engine
