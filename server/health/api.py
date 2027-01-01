from datetime import datetime
from typing import Literal

from django.conf import settings
from django.core.cache import cache
from django.db import DatabaseError, connection
from django.http import HttpRequest
from django.utils import timezone
from ninja import Router, Schema

from ai.models import INTERVIEWER, LISTENER, LISTENER_BACKUP, judges
from limits import model_state

router = Router(tags=["health"])


class Health(Schema):
    version: str


class DatabaseHealth(Schema):
    answers: bool
    checked_at: datetime


type JobState = Literal["works", "backup", "down"]


class JobHealth(Schema):
    """One job of the AI. `backup`: its first model is down, and the interviews go on."""

    job: Literal["judge", "interviewer", "listener"]
    state: JobState
    # The last daily check. Empty: it did not run yet.
    checked_at: datetime | None


@router.get("", auth=None, response=Health)
def health(request: HttpRequest) -> Health:
    # No database call: monitors ask often, and each call would keep the database awake.
    return Health(version=settings.VERSION)


@router.get("/database", auth=None, response=DatabaseHealth)
def database(request: HttpRequest) -> DatabaseHealth:
    saved: DatabaseHealth | None = cache.get("health.database")
    if saved is None:
        saved = DatabaseHealth(answers=database_answers(), checked_at=timezone.now())
        # A failure is saved for a short time only, so that 'Check again' can show the recovery.
        cache.set("health.database", saved, 60 if saved.answers else 5)
    return saved


def database_answers() -> bool:
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
            return bool(cursor.fetchone() == (1,))
    except DatabaseError:
        return False


def state_of(down: set[str], pairs: list[tuple[str, str]]) -> JobState:
    """Of a job with one or more pairs of a model and its backup."""
    if any(down.issuperset(pair) for pair in pairs):
        return "down"
    return "backup" if down & {first for first, _ in pairs} else "works"


@router.get("/models", auth=None, response=list[JobHealth])
def models(request: HttpRequest) -> list[JobHealth]:
    saved: list[JobHealth] | None = cache.get("health.models")
    if saved is None:
        down, checked_at = model_state.seen_down(), model_state.last_check()
        # Each judge has its backup, with the Google service and without it.
        pairs = [judges("practice", True), judges("practice", False)]
        saved = [
            JobHealth(job="judge", state=state_of(down, pairs), checked_at=checked_at),
            JobHealth(
                job="interviewer",
                # Without its sentence the follow-up stands alone.
                state="backup" if INTERVIEWER in down else "works",
                checked_at=checked_at,
            ),
            JobHealth(
                job="listener",
                state=state_of(down, [(LISTENER, LISTENER_BACKUP)]),
                checked_at=checked_at,
            ),
        ]
        cache.set("health.models", saved, 60)
    return saved
