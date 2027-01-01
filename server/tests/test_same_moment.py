"""Two calls at the same moment, each with its own connection to a real Postgres.

A call stops at a barrier just before its first lock, so both are on the way at the same time.
Each race runs several times, because one run can be lucky.
"""

from collections.abc import Callable, Iterator
from concurrent.futures import ThreadPoolExecutor
from functools import partial
from threading import Barrier
from urllib.parse import parse_qs, urlsplit
from uuid import uuid4

import pytest
from django.db import connection
from django.test import Client

from accounts.models import Person
from interviews.models import Interview
from teams.models import Membership, Team
from tests.conftest import MakePerson, Providers, browser, go_to
from tests.test_teams import JSON, accept, new_team, new_token

pytestmark = pytest.mark.django_db(transaction=True)

ROUNDS = range(12)


@pytest.fixture
def people(make_person: MakePerson) -> Iterator[Callable[[], tuple[Client, Client, Client]]]:
    def three() -> tuple[Client, Client, Client]:
        Team.objects.all().delete()
        Person.objects.all().delete()
        asha, ravi, mia = (browser(make_person(name)) for name in ("asha", "ravi", "mia"))
        return asha, ravi, mia

    yield three


def together(*calls: Callable[[], int]) -> list[int]:
    barrier = Barrier(len(calls))

    def run(call: Callable[[], int]) -> int:
        try:
            barrier.wait(timeout=10)
            return call()
        finally:
            connection.close()

    with ThreadPoolExecutor(len(calls)) as pool:
        return [future.result(timeout=20) for future in [pool.submit(run, one) for one in calls]]


def owner_is_a_member() -> bool:
    return all(
        Membership.objects.filter(team=team, person=team.owner_id).count() == 1
        for team in Team.objects.all()
    )


def test_two_people_and_one_invite(people: Callable[[], tuple[Client, Client, Client]]) -> None:
    for _ in ROUNDS:
        asha, ravi, mia = people()
        token = new_token(asha, new_team(asha))
        statuses = together(lambda: accept(ravi, token)[0], lambda: accept(mia, token)[0])
        assert sorted(statuses) == [200, 409]
        assert Membership.objects.count() == 2


def test_one_person_accepts_twice(people: Callable[[], tuple[Client, Client, Client]]) -> None:
    for _ in ROUNDS:
        asha, ravi, _mia = people()
        token = new_token(asha, new_team(asha))
        assert together(*[lambda: accept(ravi, token)[0]] * 2) == [200, 200]
        assert Membership.objects.count() == 2


def test_two_create_calls_with_the_same_key(
    people: Callable[[], tuple[Client, Client, Client]],
) -> None:
    for _ in ROUNDS:
        asha, _ravi, _mia = people()
        body = {"key": str(uuid4()), "name": "Blue"}
        calls = [lambda: asha.post("/api/teams", body, JSON).status_code] * 2
        assert together(*calls) == [200, 200]
        assert Team.objects.count() == 1


def test_a_hand_over_and_a_removal_of_the_same_person(
    people: Callable[[], tuple[Client, Client, Client]],
) -> None:
    for _ in ROUNDS:
        asha, ravi, _mia = people()
        team = new_team(asha)
        accept(ravi, new_token(asha, team))
        target = Person.objects.get(name="Ravi").id
        statuses = together(
            lambda: (
                asha.post(f"/api/teams/{team}/owner", {"person": str(target)}, JSON).status_code
            ),
            lambda: asha.delete(f"/api/teams/{team}/members/{target}").status_code,
        )
        # The hand-over first: Asha is no owner any more. The removal first: Ravi is no member.
        assert statuses in ([200, 403], [404, 204])
        assert owner_is_a_member()


def test_a_hand_over_and_the_new_owner_deletes_the_account(
    people: Callable[[], tuple[Client, Client, Client]],
) -> None:
    for _ in ROUNDS:
        asha, ravi, _mia = people()
        team = new_team(asha)
        accept(ravi, new_token(asha, team))
        target = Person.objects.get(name="Ravi").id
        statuses = together(
            lambda: (
                asha.post(f"/api/teams/{team}/owner", {"person": str(target)}, JSON).status_code
            ),
            lambda: ravi.delete("/api/me", {"word": "delete"}, JSON).status_code,
        )
        assert statuses in ([200, 409], [404, 204])
        assert owner_is_a_member()


def test_a_hand_over_and_the_old_owner_deletes_the_team(
    people: Callable[[], tuple[Client, Client, Client]],
) -> None:
    for _ in ROUNDS:
        asha, ravi, _mia = people()
        team = new_team(asha)
        accept(ravi, new_token(asha, team))
        target = Person.objects.get(name="Ravi").id
        statuses = together(
            lambda: (
                asha.post(f"/api/teams/{team}/owner", {"person": str(target)}, JSON).status_code
            ),
            lambda: asha.delete(f"/api/teams/{team}", {"name": "Blue"}, JSON).status_code,
        )
        # The hand-over first: the team of Ravi stays.
        assert statuses in ([200, 403], [404, 204])
        assert Team.objects.count() == (1 if statuses[0] == 200 else 0)


def test_both_providers_send_the_same_new_person_back(
    providers: Providers, people: Callable[[], tuple[Client, Client, Client]]
) -> None:
    providers.github_emails[0]["email"] = providers.google["email"] = "new@example.com"

    def back(client: Client, way: str, state: str) -> int:
        answer = client.get(f"/accounts/{way}/login/callback/", {"code": "c", "state": state})
        assert (
            "error=email_taken" in answer["Location"]
            or "try_again" in answer["Location"]
            or (answer["Location"] == "/sign-in")
        )
        return answer.status_code

    for _ in ROUNDS:
        people()
        ways = []
        for way in ("github", "google"):
            client = Client()
            where = go_to(client, way)["Location"]
            ways.append((client, way, parse_qs(urlsplit(where).query)["state"][0]))
        assert together(*[partial(back, *one) for one in ways]) == [302, 302]
        assert Person.objects.filter(email="new@example.com").count() == 1
        assert sorted(one.get("/api/me").status_code for one, _, _ in ways) == [200, 401]


def test_joining_and_deleting_the_account(
    people: Callable[[], tuple[Client, Client, Client]],
) -> None:
    for _ in ROUNDS:
        asha, ravi, _mia = people()
        token = new_token(asha, new_team(asha))
        joined, deleted = together(
            lambda: accept(ravi, token)[0],
            lambda: ravi.delete("/api/me", {"word": "delete"}, JSON).status_code,
        )
        assert joined in {200, 401, 409}
        assert deleted in {204, 409}
        gone = not Person.objects.filter(name="Ravi").exists()
        assert gone == (deleted == 204)
        assert owner_is_a_member()


def test_two_interviews_with_the_same_key(
    people: Callable[[], tuple[Client, Client, Client]],
) -> None:
    for _ in ROUNDS:
        asha, _ravi, _mia = people()
        body = {"key": str(uuid4()), "type": "concepts", "length": "short", "fields": ["os"]}
        make = partial(asha.post, "/api/interviews", body, JSON)
        assert together(*[lambda make=make: make().status_code] * 2) == [200, 200]
        assert Interview.objects.count() == 1
