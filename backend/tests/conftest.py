"""Shared fixtures: private temp DB, fixed today, TestClient."""

from __future__ import annotations

from collections.abc import Generator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient


@pytest.fixture()
def tmp_db(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Generator[Path, None, None]:
    db_path = tmp_path / "accountable.db"
    monkeypatch.setenv("ACCOUNTABLE_DB", str(db_path))
    monkeypatch.setenv("ACCOUNTABLE_TODAY", "2026-06-15")
    monkeypatch.setenv("ACCOUNTABLE_SEED", "0")

    from backend.db import reset_engine

    reset_engine()
    yield db_path
    reset_engine()


@pytest.fixture()
def client(tmp_db: Path) -> Generator[TestClient, None, None]:
    from backend.main import app

    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture()
def seeded_client(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> Generator[TestClient, None, None]:
    """App with sample data loaded on startup (ACCOUNTABLE_SEED left on)."""
    db_path = tmp_path / "seeded.db"
    monkeypatch.setenv("ACCOUNTABLE_DB", str(db_path))
    monkeypatch.setenv("ACCOUNTABLE_TODAY", "2026-06-15")
    monkeypatch.delenv("ACCOUNTABLE_SEED", raising=False)

    from backend.db import reset_engine

    reset_engine()
    from backend.main import app

    with TestClient(app) as test_client:
        yield test_client
    reset_engine()
