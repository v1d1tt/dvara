"""Which models are down (ADR 0005).

Three failures in a row, and for 30 minutes the other models of a job go first. Then the next real
call tries the model again. One success brings it back at once. The daily job counts in the same
way, so a short trouble at night never switches a model off for a day.
"""

from collections.abc import Collection
from datetime import datetime, timedelta

from django.db.models import F, Max
from django.utils import timezone

from limits.models import ModelState

TRIES = 3
REST = timedelta(minutes=30)


def down() -> set[str]:
    """The models that rest now."""
    since = timezone.now() - REST
    resting = ModelState.objects.filter(failures__gte=TRIES, failed_at__gt=since)
    return set(resting.values_list("model", flat=True))


def seen_down() -> set[str]:
    """The models that failed and did not work since then. Some of them may be tried again now."""
    return set(ModelState.objects.filter(failures__gte=TRIES).values_list("model", flat=True))


def last_check() -> datetime | None:
    last: datetime | None = ModelState.objects.aggregate(last=Max("checked_at"))["last"]
    return last


def saw(failed: Collection[str], worked: str = "") -> None:
    """What a real call saw."""
    now = timezone.now()
    for model in failed:
        ModelState.objects.get_or_create(model=model)
        known = ModelState.objects.filter(model=model)
        known.update(failures=F("failures") + 1, failed_at=now)
    if worked:
        ModelState.objects.filter(model=worked, failures__gt=0).update(failures=0)


def checked(model: str, failures: int, ms: int | None) -> None:
    """What the daily job saw. `ms` is None when no try worked."""
    now = timezone.now()
    found = {"checked_at": now, "check_ms": ms}
    if ms is None:
        found |= {"failures": failures, "failed_at": now}
    else:
        found["failures"] = 0
    ModelState.objects.update_or_create(model=model, defaults=found)
