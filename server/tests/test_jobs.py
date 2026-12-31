from datetime import timedelta

import pytest
from django.contrib.sessions.models import Session
from django.test import Client
from django.utils import timezone
from pytest_django import Settings

PATH = "/api/jobs/delete-old"
SECRET = "only-for-this-test"


@pytest.fixture(autouse=True)
def secret(settings: Settings) -> None:
    settings.CRON_SECRET = SECRET


@pytest.mark.parametrize(
    "headers",
    [
        {},
        {"Authorization": "Bearer wrong"},
        {"Authorization": f"Basic {SECRET}"},
        {"Authorization": "Bearer "},
    ],
)
def test_a_job_refuses_a_call_without_the_secret(client: Client, headers: dict[str, str]) -> None:
    assert client.get(PATH, headers=headers).status_code == 401


def test_a_job_stays_closed_when_no_secret_is_set(client: Client, settings: Settings) -> None:
    settings.CRON_SECRET = ""
    assert client.get(PATH, headers={"Authorization": "Bearer "}).status_code == 401


@pytest.mark.django_db
def test_delete_old_removes_only_ended_sessions(client: Client) -> None:
    now = timezone.now()
    Session.objects.create(session_key="ended", expire_date=now - timedelta(seconds=1))
    Session.objects.create(session_key="open", expire_date=now + timedelta(days=1))

    answer = client.get(PATH, headers={"Authorization": f"Bearer {SECRET}"})

    assert answer.status_code == 200
    assert answer.json() == {"sessions": 1}
    assert [s.session_key for s in Session.objects.all()] == ["open"]
