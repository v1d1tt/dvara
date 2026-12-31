from datetime import datetime

from django.conf import settings
from django.core.cache import cache
from django.db import DatabaseError, connection
from django.http import HttpRequest
from django.utils import timezone
from ninja import Router, Schema

router = Router(tags=["health"])


class Health(Schema):
    version: str


class DatabaseHealth(Schema):
    answers: bool
    checked_at: datetime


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


@router.get("/forgotten", auth=None, response=Health)
def forgotten(request: HttpRequest) -> Health:
    return Health(version="broken on purpose")
