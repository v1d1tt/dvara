"""How often one caller may call in a minute. The classes are those of docs/security/endpoints.md.

The counters are in Postgres, because the host runs several servers, and each one has its own
memory. A minute is a minute of the clock. So a caller can use two minutes' worth around a full
minute, which is fine for this purpose.
"""

from typing import Literal

from django.db import connection
from django.utils import timezone

from config.problems import Problem

type Limit = Literal["read", "write", "open", "speech", "ai"]

CALLS: dict[Limit, int] = {"read": 120, "write": 30, "open": 20, "speech": 60, "ai": 20}

_ADD = """
    INSERT INTO limits_count (key, minute, calls) VALUES (%s, %s, 1)
    ON CONFLICT (key, minute) DO UPDATE SET calls = limits_count.calls + 1 RETURNING calls
"""


def count(limit: Limit, caller: str) -> None:
    """One statement adds and reads. So calls at the same moment cannot all see the old number."""
    now = timezone.now()
    with connection.cursor() as cursor:
        cursor.execute(_ADD, [f"{limit}:{caller}", now.replace(second=0, microsecond=0)])
        calls = cursor.fetchone()[0]
    if calls > CALLS[limit]:
        raise Problem(429, "slow_down", 60 - now.second)
