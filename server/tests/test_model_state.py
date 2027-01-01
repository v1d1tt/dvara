"""A model that is down, the daily check and the page that shows it."""

from datetime import timedelta
from typing import Any

import pytest
from django.core.cache import cache
from django.test import Client
from django.utils import timezone
from pytest_django import Settings

from ai.check import TRIES
from ai.models import GEMINI, GEMMA, GPT_OSS, LISTENER, LISTENER_BACKUP
from limits import model_state
from limits.models import ModelState, Used
from tests.conftest import MakePerson
from tests.fake_ai import FakeAI, says, slow, status
from tests.room import Room

pytestmark = pytest.mark.django_db(transaction=True)


@pytest.fixture
def room(make_person: MakePerson) -> Room:
    return Room(make_person("asha"), "full")


def check(settings: Settings) -> dict[str, Any]:
    settings.CRON_SECRET = "s"
    answer = Client().get("/api/jobs/check-models", headers={"Authorization": "Bearer s"})
    assert answer.status_code == 200
    return {one["model"]: one for one in answer.json()}


def states(client: Client) -> list[str]:
    cache.clear()
    return [one["state"] for one in client.get("/api/health/models").json()]


def test_three_failures_and_the_backup_goes_first(room: Room, ai: FakeAI, client: Client) -> None:
    ai.plays = {GEMINI: [status(500)]}
    for _ in range(3):
        assert states(client) == ["works", "works", "works"]
        room.answer()
    assert ai.models == [GEMINI, GEMMA] * 3
    assert states(client) == ["backup", "works", "works"]
    room.answer()
    assert ai.models[6:] == [GEMMA]
    # After 30 minutes the next real call tries it again. It fails, and it rests again.
    ModelState.objects.update(failed_at=timezone.now() - timedelta(minutes=30))
    room.answer()
    room.answer()
    assert ai.models[7:] == [GEMINI, GEMMA, GEMMA]
    # It works: one success brings it back at once.
    ModelState.objects.update(failed_at=timezone.now() - timedelta(minutes=30))
    ai.plays = {}
    room.answer()
    room.answer()
    assert ai.models[10:] == [GEMINI, GEMINI]
    assert states(client) == ["works", "works", "works"]


def test_a_success_between_failures_starts_the_count_again(room: Room, ai: FakeAI) -> None:
    for play in (status(500), status(500), lambda body: 0.0, status(500), status(500)):
        ai.plays = {GEMINI: [play]}
        room.answer()
    assert model_state.down() == set()


def test_a_resting_model_still_helps_when_the_other_one_fails(room: Room, ai: FakeAI) -> None:
    model_state.checked(GEMINI, TRIES, None)
    ai.plays = {GEMMA: [status(500)]}
    room.answer()
    assert ai.models == [GEMMA, GEMINI]
    assert room.turn == 2


def test_no_sentence_while_the_interviewer_rests(room: Room, ai: FakeAI, client: Client) -> None:
    model_state.checked(GEMMA, TRIES, None)
    ai.shown = {1: 1}
    room.answer()
    assert room.asked["is_follow_up"]
    assert (room.asked["bridge"], ai.bridges) == ("", 0)
    assert states(client) == ["backup", "backup", "works"]


def test_the_status_when_nobody_can_judge(client: Client) -> None:
    model_state.checked(GEMMA, TRIES, None)
    model_state.checked(GPT_OSS, TRIES, None)
    assert states(client) == ["down", "backup", "works"]


def test_the_status_is_saved_for_a_minute(client: Client) -> None:
    first = client.get("/api/health/models").json()
    assert [one["checked_at"] for one in first] == [None, None, None]
    model_state.checked(GEMINI, TRIES, None)
    assert client.get("/api/health/models").json() == first


# The daily check


def test_the_check_asks_every_model(ai: FakeAI, settings: Settings, client: Client) -> None:
    ai.shown = {1: 1}
    found = check(settings)
    assert set(found) == {GEMINI, GEMMA, GPT_OSS, LISTENER, LISTENER_BACKUP}
    assert all(one["works"] and one["ms"] is not None for one in found.values())
    assert len(ai.calls) == 5
    # Cloudflare counts these units too, so our budget does.
    assert Used.objects.get().units == pytest.approx(10 + 10 + 5 + 5)
    assert set(ModelState.objects.values_list("failures", flat=True)) == {0}
    assert ModelState.objects.exclude(checked_at=None).count() == 5
    assert client.get("/api/health/models").json()[0]["checked_at"]


def test_the_check_tries_three_times(ai: FakeAI, settings: Settings) -> None:
    ai.plays = {
        GEMINI: [status(500)],
        GEMMA: [status(500), says("No.", units=4), lambda body: 0.0],
        LISTENER: [status(429)],
    }
    found = check(settings)
    assert [found[model]["works"] for model in (GEMINI, GEMMA, GPT_OSS, LISTENER)] == [
        *(False, True),
        *(True, False),
    ]
    assert found[GEMINI]["ms"] is None
    assert ai.models.count(GEMINI) == ai.models.count(GEMMA) == 3
    assert model_state.down() == {GEMINI, LISTENER}
    assert Used.objects.get().units == 4 + 10 + 10 + 5


def test_the_check_brings_a_model_back(ai: FakeAI, settings: Settings) -> None:
    model_state.checked(GEMINI, TRIES, None)
    check(settings)
    assert model_state.down() == set()


def test_a_slow_model_does_not_hold_the_check(
    ai: FakeAI, settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("ai.check.LIMIT", 0.05)
    ai.plays = {GPT_OSS: [slow(5)]}
    assert check(settings)[GPT_OSS]["works"] is False
