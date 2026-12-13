"""Calendar 'today' for late deals, follow-ups, and seed dates."""

from __future__ import annotations

import os
from datetime import date


def today() -> date:
    """Return ACCOUNTABLE_TODAY (YYYY-MM-DD) when set, else the machine's local date.

    The environment is read on every call so tests can change the day between calls.
    """
    raw = os.environ.get("ACCOUNTABLE_TODAY")
    if raw:
        return date.fromisoformat(raw)
    return date.today()
