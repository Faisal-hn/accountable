from __future__ import annotations

from datetime import date

import pytest

from backend.clock import today


def test_today_reads_the_environment(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ACCOUNTABLE_TODAY", "2026-06-15")
    assert today() == date(2026, 6, 15)

    monkeypatch.setenv("ACCOUNTABLE_TODAY", "2024-01-02")
    assert today() == date(2024, 1, 2)

    monkeypatch.delenv("ACCOUNTABLE_TODAY", raising=False)
    # Without the override, today() falls back to the machine local date.
    assert today() == date.today()
