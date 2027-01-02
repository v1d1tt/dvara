from datetime import timedelta
from uuid import uuid4

import pytest
from django.test import Client
from django.utils import timezone
from pytest_django import Settings

from accounts.models import Session
from teams.models import MemberInvite, Membership, Team
from tests.conftest import MakePerson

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
    assert answer.json() == {
        **{"sessions": 1, "member_invites": 0},
        **{"graph_rows": 0, "ended_interviews": 0, "trials": 0, "starts": 0, "counts": 0},
        **{"candidates": 0, "test_runs": 0},
    }
    assert [s.session_key for s in Session.objects.all()] == ["open"]


def test_delete_old_removes_invites_30_days_after_their_end(
    client: Client, make_person: MakePerson
) -> None:
    asha = make_person("asha")
    team = Team.objects.create(name="Blue", owner=asha, create_key=uuid4())
    Membership.objects.create(team=team, person=asha)
    now = timezone.now()
    for name, ended in {"old": 31, "young": 29}.items():
        MemberInvite.objects.create(
            team=team, token_hash=name, create_key=uuid4(), ends_at=now - timedelta(days=ended)
        )
    answer = client.get(PATH, headers={"Authorization": f"Bearer {SECRET}"})
    assert answer.json()["member_invites"] == 1
    assert [one.token_hash for one in MemberInvite.objects.all()] == ["young"]
