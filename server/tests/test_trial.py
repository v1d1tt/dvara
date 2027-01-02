"""One question without an account: the cookie of a visitor opens one interview and nothing else."""

from datetime import timedelta
from typing import Any

import pytest
from django.conf import settings as live_settings
from django.db import IntegrityError
from django.test import Client
from django.utils import timezone
from pytest_django import Settings

from ai.models import GEMMA, GPT_OSS
from config.access import token_hash
from interviews.models import Interview
from limits import budget
from limits.models import Count, Reservation, Start, Used
from tests.conftest import MakePerson, browser
from tests.fake_ai import FakeAI, status
from tests.room import Room, graph_rows
from tests.test_me import rows_with
from tests.test_rights import HIDDEN, NOBODY, ROUTES, World, call, world  # noqa: F401

pytestmark = pytest.mark.django_db(transaction=True)

JSON = "application/json"
BY_COOKIE = ("holder", "holder, but never a candidate")
COOKIE = live_settings.INTERVIEW_COOKIE_NAME


class Visitor(Room):
    """A browser without an account."""

    def __init__(self, address: str = "203.0.113.9", client: Client | None = None) -> None:
        self.client = client or Client(headers={"x-vercel-forwarded-for": address})
        self.answered = self.try_it()
        if self.answered.status_code == 200:
            self.state: dict[str, Any] = self.answered.json()
            self.id = self.state["id"]

    def try_it(self, **headers: str) -> Any:
        return self.client.post("/api/trial", {"type": "concepts"}, JSON, headers=headers)


def test_a_visitor_answers_one_question_and_sees_the_points(ai: FakeAI) -> None:
    visitor = Visitor()
    assert visitor.state["state"] == "listening"
    assert len(visitor.state["turns"]) == 1
    ai.shown = {1: 1}
    assert visitor.answer("My first try.") == 200
    assert visitor.asked["is_follow_up"]
    # Not before the end: the points would give the answer away.
    early = visitor.client.get(f"/api/interviews/{visitor.id}/report")
    assert (early.status_code, early.json()) == (409, {"code": "not_over"})
    ai.shown = {}
    while visitor.state["state"] != "scored":
        assert visitor.answer(None) == 200
    report = visitor.report()
    assert (report["state"], report["has_writer"], report["can_go_on"]) == ("scored", False, False)
    [question] = report["skills"][0]["questions"]
    points = question["points"]
    quote = {"turn": 1, "sentence": 1, "text": "My first try."}
    assert [one["quote"] for one in points] == [quote] + [None] * (len(points) - 1)
    assert ai.writers == []
    assert points[0]["text"] == visitor.saved(1).question.points[0]["text"]
    assert not Reservation.objects.exists()
    assert Used.objects.get().group == "visitors"


def test_the_points_of_later_answers_count_too(ai: FakeAI) -> None:
    visitor = Visitor()
    ai.shown = {1: 1}  # The follow-up gets the points that are missing. Its point 1 is another one.
    visitor.answer("One.")
    visitor.answer("Two.")
    while visitor.state["state"] != "scored":
        visitor.answer(None)
    points = visitor.report()["skills"][0]["questions"][0]["points"]
    assert sum(one["quote"] is not None for one in points) == 2


def test_visitors_never_reach_google(ai: FakeAI) -> None:
    ai.plays = {GEMMA: [status(500)], GPT_OSS: [status(500)]}
    visitor = Visitor()
    visitor.answer()
    assert ai.models == [GEMMA, GPT_OSS]
    assert {request.url.host for _, _, request in ai.calls} == {"api.cloudflare.com"}


def test_the_cookie(settings: Settings) -> None:
    settings.LIVE, settings.INTERVIEW_COOKIE_NAME = True, "__Host-interview"
    cookie = Visitor().answered.cookies["__Host-interview"]
    assert (cookie["secure"], cookie["httponly"], cookie["samesite"]) == (True, True, "Lax")
    assert (cookie["path"], cookie["domain"], cookie["max-age"]) == ("/", "", 24 * 60 * 60)
    assert len(cookie.value) >= 43
    assert Interview.objects.get().cookie_hash == token_hash(cookie.value)


def test_a_browser_gets_the_same_question_again() -> None:
    visitor = Visitor()
    again = visitor.try_it()
    assert again.json()["id"] == visitor.id
    assert not again.cookies
    visitor.answer(None)
    assert visitor.try_it().json()["state"] == "scored"
    assert Interview.objects.count() == 1


@pytest.mark.limits
def test_three_questions_for_one_network_address() -> None:
    one, two, three = Visitor(), Visitor(), Visitor()
    assert len({one.id, two.id, three.id}) == 3
    fourth = Visitor().answered
    assert (fourth.status_code, fourth.json()["code"]) == (429, "limit_trial")
    assert fourth["Retry-After"] == str(fourth.json()["seconds"])
    assert not fourth.cookies
    assert Visitor("203.0.113.10").answered.status_code == 200


@pytest.mark.limits
def test_a_false_address_gives_no_new_question() -> None:
    for _ in range(3):
        Visitor()
    client = Client(headers={"x-vercel-forwarded-for": "203.0.113.9"})
    visitor = Visitor(client=client)
    for name in ("x-forwarded-for", "x-real-ip", "forwarded", "client-ip", "cf-connecting-ip"):
        assert visitor.try_it(**{name: "198.51.100.7"}).status_code == 429, name


@pytest.mark.limits
def test_an_empty_pot_of_the_visitors() -> None:
    Used.objects.create(day=budget.today(), group="visitors", units=budget.VISITORS_AT_MOST)
    answer = Visitor().answered
    assert (answer.status_code, answer.json()["code"]) == (429, "pot_empty")
    assert not Interview.objects.exists()
    assert not Start.objects.exists()


# The cookie opens nothing else


def test_the_cookie_against_every_route(
    world: World,  # noqa: F811
    settings: Settings,
) -> None:
    """The own interview, and the one of somebody else."""
    settings.CRON_SECRET = "only-for-this-test"
    foreign = world.interview
    assert len(ROUTES) >= 40
    for method, path, who in ROUTES:
        Interview.objects.exclude(id=foreign.id).delete()  # Their pot is small.
        visitor = Visitor()
        world.interview = foreign
        status, code = call(visitor.client, method, world.address(path, world.asha))
        if who == "all":
            assert status < 500, path
        else:
            assert (status, code) == (HIDDEN if who in BY_COOKIE else NOBODY), path
        if ":interview}" in path:
            world.interview = visitor.row
            status, code = call(visitor.client, method, world.address(path, world.asha))
            if who in BY_COOKIE:
                assert (status, code) not in (NOBODY, HIDDEN), path
                assert status < 500, path
            else:
                assert (status, code) == NOBODY, path
    assert Interview.objects.filter(id=foreign.id, state="ready").exists()


def test_a_person_with_the_cookie_keeps_all_rights(make_person: MakePerson) -> None:
    asha = make_person("asha")
    room = Room(asha)
    visitor = Visitor(client=room.client)
    assert visitor.look()["id"] == visitor.id
    assert room.look()["id"] == room.id
    listed = room.client.get("/api/interviews").json()["interviews"]
    assert [one["id"] for one in listed] == [room.id]


def test_a_wrong_cookie_opens_nothing() -> None:
    visitor = Visitor()
    address = f"/api/interviews/{visitor.id}"
    for value in ("", "x", token_hash("x"), visitor.row.cookie_hash or "-"):
        client = Client()
        client.cookies[COOKIE] = value
        assert client.get(address).status_code == 401


def test_the_database_wants_exactly_one_holder(make_person: MakePerson) -> None:
    Visitor()
    for change in ({"cookie_hash": None}, {"person": make_person("asha")}):
        with pytest.raises(IntegrityError, match="one_holder"):
            Interview.objects.update(**change)


# After the day


def test_after_a_day_nothing_is_left(
    client: Client, settings: Settings, ai: FakeAI, make_person: MakePerson
) -> None:
    settings.CRON_SECRET = "s"
    stays = Room(make_person("asha"))
    visitor = Visitor()
    ai.shown = {1: 1}
    visitor.answer("My secret words.")
    assert graph_rows(visitor.id) > 0
    assert rows_with("My secret") == ["interviews_turn"]

    def clean(hours: float) -> dict[str, int]:
        past = timezone.now() - timedelta(hours=hours)
        Interview.objects.update(created_at=past)
        Count.objects.update(minute=past)
        found: dict[str, int] = client.get(
            "/api/jobs/delete-old", headers={"Authorization": "Bearer s"}
        ).json()
        return found

    assert clean(10.9)["trials"] == 0
    Start.objects.update(day=budget.today() - timedelta(days=1))
    found = clean(11)  # The job runs every 12 hours, so this is before the 24 hours are over.
    assert (found["trials"], found["starts"]) == (1, 2)
    assert rows_with("My secret") == rows_with(visitor.id) == []
    assert graph_rows(visitor.id) == 0
    assert Count.objects.count() == 0
    assert stays.look()["state"] == "listening"
    assert visitor.client.get(f"/api/interviews/{visitor.id}").status_code == 401
    # The old cookie gives a new question now.
    assert Visitor(client=visitor.client).id != visitor.id


def test_an_answer_does_not_make_a_visit_longer(ai: FakeAI) -> None:
    visitor = Visitor()
    before = visitor.row.ends_at
    ai.shown = {1: 1}
    visitor.answer()
    assert visitor.row.ends_at == before
    Interview.objects.update(ends_at=timezone.now())
    assert visitor.look()["end_reason"] == "end_date"
    assert browser().get(f"/api/interviews/{visitor.id}").status_code == 401


def test_the_next_visitor_cleans_up_when_no_job_ran(ai: FakeAI) -> None:
    old = Visitor()
    Interview.objects.update(created_at=timezone.now() - timedelta(hours=11))
    assert Visitor("203.0.113.10").id == str(Interview.objects.get().id) != old.id
