"""The budget of the day, the limits of a person and an address, and the calls in a minute."""

from collections.abc import Callable, Iterator
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import uuid4

import pytest
from django.core.cache import cache
from django.db import connections
from django.test import Client, RequestFactory
from django.utils import timezone

from accounts.models import Person
from ai.models import GEMINI, GEMMA
from config.problems import Problem
from interviews import steps
from interviews.models import Interview, Turn
from limits import budget, rates
from limits.address import address_of
from limits.models import Count, Reservation, Start, Used
from tests.conftest import MakePerson, browser
from tests.fake_ai import FakeAI, says, status
from tests.room import Room
from tests.test_same_moment import together

pytestmark = [pytest.mark.django_db(transaction=True), pytest.mark.limits]

ROUNDS = range(20)
FULL = budget.amount("full")
FITS = budget.STUDENTS.units // FULL


@pytest.fixture
def many_connections() -> Iterator[None]:
    """Each call of a race gets its own connection at once. The server has a pool of five."""
    connection: Any = connections["default"]
    pool = connection.settings_dict["OPTIONS"]["pool"]
    connection.close_pool()
    connection.settings_dict["OPTIONS"]["pool"] = {**pool, "max_size": 50}
    yield
    connection.close_pool()
    connection.settings_dict["OPTIONS"]["pool"] = pool


@pytest.fixture
def same_minute(monkeypatch: pytest.MonkeyPatch) -> datetime:
    """A full minute in the middle of a test would start the counters again."""
    now = datetime(2027, 1, 5, 12, 0, 20, tzinfo=UTC)

    class Clock:
        now = staticmethod(lambda: datetime(2027, 1, 5, 12, 0, 20, tzinfo=UTC))

    monkeypatch.setattr(rates, "timezone", Clock)
    return now


def new_interviews(person: Person, count: int = 1, length: Any = "full") -> list[Interview]:
    return [steps.create(person, uuid4(), length, ["dsa", "os"]) for _ in range(count)]


def begin(interview: Interview) -> Callable[[], int]:
    """A start gives 200, or the status of the refusal."""

    def run() -> int:
        try:
            return 200 if steps.start(interview.id) else 409
        except Problem as problem:
            return problem.status

    return run


def try_it(address: str) -> Callable[[], int]:
    def run() -> int:
        try:
            steps.create_trial(address)
        except Problem as problem:
            return problem.status
        return 200

    return run


def all_ready_again() -> None:
    Turn.objects.all().delete()
    Reservation.objects.all().delete()
    Start.objects.all().delete()
    Interview.objects.update(state="ready")


def fill(group: budget.Group, units: float) -> None:
    Used.objects.update_or_create(day=budget.today(), group=group, defaults={"units": units})


# Many calls at the same moment


def test_50_starts_at_once_never_go_over_the_pot(
    make_person: MakePerson, many_connections: None
) -> None:
    waiting = [new_interviews(make_person(f"p{number}"))[0] for number in range(50)]
    for _ in ROUNDS:
        all_ready_again()
        results = together(*map(begin, waiting))
        assert (results.count(200), results.count(429)) == (FITS, 50 - FITS)
        assert budget.taken(budget.STUDENTS.groups) == FITS * FULL <= budget.STUDENTS.units
        # The refused ones left nothing behind.
        assert Start.objects.count() == Turn.objects.count() == FITS
        # The units of the candidates are all still there.
        assert budget.has_room("candidates", budget.CANDIDATES.units)


def test_50_starts_while_others_use_units(make_person: MakePerson, many_connections: None) -> None:
    """Used units move from 'put aside' to 'used' in the same moment. No sum may miss them."""
    people = [make_person(f"p{number}") for number in range(35)]
    waiting = [new_interviews(person)[0] for person in people]
    for _ in ROUNDS:
        all_ready_again()
        Used.objects.all().delete()
        running, others = waiting[:15], waiting[15:]
        assert {begin(one)() for one in running} == {200}

        def use(one: Interview) -> Callable[[], int]:
            def run() -> int:
                for _ in range(5):
                    budget.spend(one.id, "practice", 50)
                return 0

            return run

        results = together(*map(begin, others), *map(use, running))
        assert results.count(200) == FITS - 15
        assert budget.taken(budget.STUDENTS.groups) == FITS * FULL
        assert Used.objects.get().units == 15 * 250


def test_one_person_starts_20_interviews_at_once(
    make_person: MakePerson, many_connections: None
) -> None:
    waiting = new_interviews(make_person("asha"), 20)
    for _ in ROUNDS:
        all_ready_again()
        results = together(*map(begin, waiting))
        assert (results.count(200), results.count(429)) == (2, 18)


def test_20_visitors_of_one_address_at_once(many_connections: None) -> None:
    for _ in ROUNDS:
        Interview.objects.all().delete()
        Start.objects.all().delete()
        results = together(*[try_it("203.0.113.9")] * 20)
        assert (results.count(200), results.count(429)) == (3, 17)
        assert Interview.objects.count() == 3


def test_visitors_get_only_their_part_of_the_pot(many_connections: None) -> None:
    fits = budget.VISITORS_AT_MOST // budget.amount("one")
    for _ in range(5):
        Interview.objects.all().delete()
        Start.objects.all().delete()
        results = together(*(try_it(f"203.0.113.{number}") for number in range(30)))
        assert results.count(200) == fits
    assert budget.has_room("students", budget.STUDENTS.units - budget.VISITORS_AT_MOST)


def test_100_calls_at_once_are_all_counted(
    make_person: MakePerson, many_connections: None, same_minute: datetime
) -> None:
    def call() -> int:
        try:
            rates.count("write", "asha")
        except Problem:
            return 429
        return 200

    results = together(*[call] * 50) + together(*[call] * 50)
    assert results.count(200) == rates.CALLS["write"]
    assert Count.objects.get().calls == 100


# The pot of the day


@pytest.fixture
def asha(make_person: MakePerson) -> Person:
    return make_person("asha")


def refused(answer: Any) -> tuple[int, str, bool]:
    """The status, the code, and if header and body name the same useful number of seconds."""
    body = answer.json()
    same = answer["Retry-After"] == str(body["seconds"])
    return answer.status_code, body["code"], same and 1 <= body["seconds"] <= 24 * 60 * 60


def start(room: Room) -> tuple[int, str, bool]:
    return refused(room.client.post(f"/api/interviews/{room.id}/start"))


def test_an_empty_pot_refuses_a_start_and_keeps_it_possible(asha: Person, ai: FakeAI) -> None:
    fill("students", budget.STUDENTS.units - budget.amount("short") + 1)
    room = Room(asha, start=False)
    assert start(room) == (429, "pot_empty", True)
    assert room.look()["state"] == "ready"
    assert Start.objects.count() == 0
    fill("students", budget.STUDENTS.units - budget.amount("short"))
    assert room.post("start") == 200


def test_a_running_interview_goes_on_to_its_end_without_any_units(asha: Person, ai: FakeAI) -> None:
    room = Room(asha)
    fill("students", 50_000)
    for _ in range(9):
        assert room.answer() == 200
        if room.state["state"] == "scored":
            break
    assert room.state["end_reason"] == "all_questions"
    assert not Reservation.objects.exists()


def test_after_a_long_break_the_next_answer_needs_new_units(asha: Person, ai: FakeAI) -> None:
    room = Room(asha)
    assert room.answer() == 200
    Reservation.objects.update(lives_until=timezone.now() - timedelta(seconds=1))
    fill("students", budget.STUDENTS.units)
    body = {"turn": room.turn, "text": "My long text.", "signals": {}}
    answer = room.client.post(f"/api/interviews/{room.id}/answers", body, "application/json")
    assert refused(answer) == (429, "pot_empty", True)
    # Nothing changed, so the page can send the same text later.
    assert room.look()["state"] == "listening"
    assert room.saved(room.turn).answer == ""
    fill("students", 0)
    assert room.answer("My long text.") == 200
    assert Reservation.objects.get().lives_until > timezone.now() + timedelta(minutes=59)
    # The same interview again: it does not count as a second start.
    assert Start.objects.count() == 1


def test_after_a_long_break_a_new_try_needs_units_too(asha: Person, ai: FakeAI) -> None:
    ai.plays = {GEMINI: [status(500)], GEMMA: [status(500)]}
    room = Room(asha)
    assert room.answer() == 200
    assert room.state["can_go_on"]
    Reservation.objects.update(lives_until=timezone.now() - timedelta(seconds=1))
    fill("students", budget.STUDENTS.units)
    answer = room.client.post(f"/api/interviews/{room.id}/continue")
    assert refused(answer) == (429, "pot_empty", True)
    assert room.look()["can_go_on"]


def test_each_answer_makes_the_reservation_live_longer(asha: Person, ai: FakeAI) -> None:
    room = Room(asha)
    Reservation.objects.update(lives_until=timezone.now() + timedelta(seconds=30))
    room.answer()
    assert Reservation.objects.get().lives_until > timezone.now() + timedelta(minutes=59)


def test_a_forgotten_interview_blocks_the_pot_only_for_an_hour(asha: Person) -> None:
    Room(asha, "full")
    assert budget.taken(("students",)) == FULL
    Reservation.objects.update(lives_until=timezone.now() - timedelta(seconds=59))
    assert budget.taken(("students",)) == FULL  # Its next answer may be on the way.
    Reservation.objects.update(lives_until=timezone.now() - timedelta(seconds=61))
    assert budget.taken(("students",)) == 0


def test_units_count_once_and_also_around_midnight(
    asha: Person, monkeypatch: pytest.MonkeyPatch
) -> None:
    room, students = Room(asha, "full"), budget.STUDENTS.groups
    budget.spend(room.row.id, "practice", 100)
    assert budget.taken(students) == FULL
    tomorrow = budget.today() + timedelta(days=1)
    monkeypatch.setattr(budget, "today", lambda: tomorrow)
    assert budget.taken(students) == FULL - 100
    budget.spend(room.row.id, "practice", 50)
    assert budget.taken(students) == FULL - 100
    assert Used.objects.get(day=tomorrow).units == 50
    # More than it put aside: now the real number counts.
    budget.spend(room.row.id, "practice", 400)
    assert budget.taken(students) == 450
    # Nobody can take more than the rest of the day.
    assert not budget.has_room("students", budget.STUDENTS.units - 449)


def test_real_units_count_for_the_day_also_without_the_interview(asha: Person, ai: FakeAI) -> None:
    ai.shown = {1: 1}
    ai.plays = {GEMINI: [status(500)]}  # The backup uses 10 units and the sentence 2.
    room = Room(asha)
    room.answer()
    assert Used.objects.get().units == room.saved(1).units == Reservation.objects.get().used == 12
    budget.spend(uuid4(), "practice", 5)
    assert Used.objects.get().units == 17


def test_units_of_failed_answers_count(asha: Person, ai: FakeAI) -> None:
    bad = [says("No.", units=7)]
    ai.plays = {GEMINI: [status(500)], GEMMA: bad}
    room = Room(asha)
    room.answer()
    assert room.state["can_go_on"]
    assert Used.objects.get().units == 14


def test_the_end_gives_the_rest_back(asha: Person, ai: FakeAI) -> None:
    room = Room(asha)
    room.answer(None)
    assert room.post("end") == 200
    assert budget.taken(("students",)) == budget.amount("short")  # The writer comes next.
    assert room.post("continue") == 200
    assert not Reservation.objects.exists()
    assert budget.taken(("students",)) == Used.objects.get().units == 4  # One call of the writer.


def test_candidates_have_their_own_pot(asha: Person) -> None:
    fill("students", budget.STUDENTS.units)
    assert budget.has_room("candidates", budget.CANDIDATES.units)
    fill("candidates", budget.CANDIDATES.units)
    fill("students", 0)
    assert not budget.has_room("candidates", 1)
    assert budget.has_room("students", budget.STUDENTS.units)
    assert budget.CANDIDATES.units + budget.STUDENTS.units == 10_000


# The starts of a person


def test_the_third_interview_of_a_day_is_refused(asha: Person, ai: FakeAI) -> None:
    for _ in range(2):
        Room(asha)
    third = Room(asha, start=False)
    assert start(third) == (429, "limit_interview", True)
    today = third.client.get("/api/interviews/choices").json()["today"]
    assert (today["started"], today["limit"]) == (2, 2)
    assert datetime.fromisoformat(today["new_at"]) == budget.next_day()
    Start.objects.update(day=budget.today() - timedelta(days=1))
    assert third.post("start") == 200


def test_a_start_without_an_answer_does_not_count(asha: Person, ai: FakeAI) -> None:
    ended, deleted = Room(asha), Room(asha)
    assert Start.objects.count() == 2
    assert ended.post("end") == 200
    assert deleted.client.delete(f"/api/interviews/{deleted.id}").status_code == 204
    assert Start.objects.count() == 0


def test_deleting_gives_no_new_start(asha: Person, ai: FakeAI, make_person: MakePerson) -> None:
    for _ in range(2):
        room = Room(asha)
        room.answer(None)
        room.client.delete(f"/api/interviews/{room.id}")
    assert start(Room(asha, start=False))[0] == 429
    browser(asha).delete("/api/me", {"word": "delete"}, "application/json")
    assert start(Room(make_person("asha"), start=False))[0] == 429
    assert Room(make_person("ravi")).state["state"] == "listening"


# Calls in a minute


def test_too_many_calls_get_the_seconds_to_wait(
    make_person: MakePerson, same_minute: datetime
) -> None:
    asha, ravi = browser(make_person("asha")), browser(make_person("ravi"))
    writes = [asha.patch("/api/me", {}, "application/json") for _ in range(31)]
    assert [one.status_code for one in writes] == [200] * 30 + [429]
    assert refused(writes[-1]) == (429, "slow_down", True)
    assert writes[-1]["Retry-After"] == "40"
    # Reads have their own counter, and so has everybody else.
    assert asha.get("/api/me").status_code == 200
    assert ravi.patch("/api/me", {}, "application/json").status_code == 200


def test_refused_calls_count_too(make_person: MakePerson, same_minute: datetime) -> None:
    client = browser(make_person("asha"))
    statuses = [client.get(f"/api/interviews/{uuid4()}").status_code for _ in range(121)]
    assert statuses == [404] * 120 + [429]
    strangers = [Client().get("/api/me").status_code for _ in range(121)]
    assert strangers == [401] * 120 + [429]


def test_the_ways_of_the_sign_in_package_have_a_limit(same_minute: datetime) -> None:
    calls = [Client().get("/accounts/github/login/callback/") for _ in range(21)]
    assert 429 not in {one.status_code for one in calls[:20]}
    assert (calls[-1].status_code, calls[-1]["Retry-After"]) == (429, "40")


def test_the_database_holds_no_address_and_no_id(asha: Person, same_minute: datetime) -> None:
    browser(asha).get("/api/me")
    Client().get("/api/me")
    steps.create_trial("203.0.113.9")
    saved = f"{list(Count.objects.values())} {list(Start.objects.values())}"
    for secret in (str(asha.id), "127.0.0.1", "203.0.113", str(Interview.objects.get().id)):
        assert secret not in saved


# The address


@pytest.mark.parametrize(
    ("headers", "expected"),
    [
        ({}, "127.0.0.1"),
        ({"x-vercel-forwarded-for": "203.0.113.9"}, "203.0.113.9"),
        # What a visitor can send: it changes nothing.
        (
            {
                "x-vercel-forwarded-for": "203.0.113.9",
                "x-forwarded-for": "198.51.100.1",
                "x-real-ip": "198.51.100.1",
                "forwarded": "for=198.51.100.1",
            },
            "203.0.113.9",
        ),
        ({"x-forwarded-for": "198.51.100.1"}, "127.0.0.1"),
        # All addresses of one IPv6 network are one caller.
        ({"x-vercel-forwarded-for": "2001:db8:1:2:aaaa::1"}, "2001:db8:1:2::"),
        ({"x-vercel-forwarded-for": "2001:db8:1:2:bbbb::9"}, "2001:db8:1:2::"),
        ({"x-vercel-forwarded-for": "2001:db8:1:3::9"}, "2001:db8:1:3::"),
        ({"x-vercel-forwarded-for": "::ffff:203.0.113.9"}, "203.0.113.9"),
        ({"x-vercel-forwarded-for": "198.51.100.1, 203.0.113.9"}, "unknown"),
        ({"x-vercel-forwarded-for": "x"}, "unknown"),
    ],
)
def test_the_address_of_a_caller(headers: dict[str, str], expected: str) -> None:
    assert address_of(RequestFactory().get("/", headers=headers)) == expected


# What the pages ask


def test_the_budget_route(client: Client) -> None:
    assert client.get("/api/budget").json() == {
        "students": True,
        "visitors": True,
        "new_at": budget.next_day().isoformat().replace("+00:00", "Z"),
    }
    fill("visitors", 990)
    assert client.get("/api/budget").json()["visitors"] is True  # Saved for 60 s.
    cache.clear()
    answer = client.get("/api/budget").json()
    assert (answer["visitors"], answer["students"]) == (False, True)
    cache.clear()
    fill("students", 5_900)
    assert client.get("/api/budget").json()["students"] is False
