import time

import pytest
from django.core.cache import cache
from django.db import OperationalError, connection
from django.test import Client
from pytest_django import DjangoAssertNumQueries, Settings


@pytest.fixture(autouse=True)
def empty_cache() -> None:
    cache.clear()


def test_health_names_the_version_and_does_not_touch_the_database(
    client: Client, settings: Settings
) -> None:
    # Without the `db` fixture, pytest-django fails on every database call.
    settings.VERSION = "37cb70a"
    answer = client.get("/api/health")
    assert answer.status_code == 200
    assert answer.json() == {"version": "37cb70a"}


@pytest.mark.django_db
def test_the_database_check_asks_once_and_saves_the_answer(
    client: Client, django_assert_num_queries: DjangoAssertNumQueries
) -> None:
    with django_assert_num_queries(1):
        first = client.get("/api/health/database")
        second = client.get("/api/health/database")
    assert first.status_code == 200
    assert first.json()["answers"] is True
    assert second.json() == first.json()


@pytest.mark.django_db
def test_a_silent_database_is_an_answer_and_not_a_crash(
    client: Client, monkeypatch: pytest.MonkeyPatch
) -> None:
    def broken() -> None:
        raise OperationalError("password=secret host=db.example")

    monkeypatch.setattr(connection, "cursor", broken)
    answer = client.get("/api/health/database")
    assert answer.status_code == 200
    assert answer.json()["answers"] is False
    assert "secret" not in answer.content.decode()


@pytest.mark.django_db
def test_a_recovery_shows_after_some_seconds(
    client: Client, monkeypatch: pytest.MonkeyPatch
) -> None:
    def broken() -> None:
        raise OperationalError

    with monkeypatch.context() as patch:
        patch.setattr(connection, "cursor", broken)
        assert client.get("/api/health/database").json()["answers"] is False
    later = time.time() + 6
    monkeypatch.setattr(time, "time", lambda: later)
    assert client.get("/api/health/database").json()["answers"] is True
