"""The engine in a real server: clients that leave, a server that is killed, two calls at once."""

import os
import socket
import subprocess
import sys
import time
from collections.abc import Callable, Iterator
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from pathlib import Path
from threading import Barrier
from typing import Any
from uuid import uuid4

import pytest
import requests
from django.db import connection
from django.test import Client
from django.utils import timezone

from interviews.models import Interview, Turn
from limits.models import Count
from reports.models import Report
from tests.conftest import MakePerson, browser
from tests.room import SIGNALS

pytestmark = pytest.mark.django_db(transaction=True)

SERVER = Path(__file__).parents[1]


def free_port() -> int:
    with socket.socket() as one:
        one.bind(("127.0.0.1", 0))
        return int(one.getsockname()[1])


def wait_for(ready: Callable[[], object], seconds: float = 20) -> None:
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        try:
            if ready():
                return
        except requests.RequestException:
            pass
        time.sleep(0.05)
    raise AssertionError("it took too long")


class World:
    """A server on a real port with the test database, and the made-up AI services."""

    def __init__(self) -> None:
        self.port, self.ai_port = free_port(), free_port()
        self.address = f"http://127.0.0.1:{self.port}"
        self.ai = subprocess.Popen(
            [sys.executable, "-m", "tests.fake_ai_server", str(self.ai_port)], cwd=SERVER
        )
        wait_for(lambda: requests.get(f"http://127.0.0.1:{self.ai_port}", timeout=1))
        self.start()

    def start(self) -> None:
        one = connection.settings_dict
        user = f"{one['USER']}@" if one["USER"] else ""
        place = f"{one['HOST'] or 'localhost'}:{one['PORT'] or 5432}"
        environment = os.environ | {
            "DATABASE_URL": f"postgresql://{user}{place}/{one['NAME']}",
            "AI_ADDRESS": f"http://127.0.0.1:{self.ai_port}",
            "GEMINI_API_KEY": "x",
            "CLOUDFLARE_ACCOUNT_ID": "x",
            "CLOUDFLARE_API_TOKEN": "x",
        }
        command = ["uvicorn", "config.asgi:application", "--port", str(self.port)]
        self.server = subprocess.Popen(
            [sys.executable, "-m", *command, "--lifespan", "off", "--log-level", "critical"],
            cwd=SERVER,
            env=environment,
        )
        wait_for(lambda: requests.get(f"{self.address}/api/health", timeout=1).ok)

    def kill(self) -> None:
        self.server.kill()
        self.server.wait()

    def play(self, play: str) -> None:
        address = f"http://127.0.0.1:{self.ai_port}/play"
        requests.post(address, json={"play": play}, timeout=5)

    def stop(self) -> None:
        for program in (self.server, self.ai):
            program.kill()
            program.wait()


@pytest.fixture(scope="module")
def running(django_db_setup: None, django_db_blocker: Any) -> Iterator[World]:
    with django_db_blocker.unblock():
        world = World()
    yield world
    world.stop()


@pytest.fixture
def world(running: World) -> World:
    running.play("normal")
    return running


class Person:
    """A browser that talks to the real server."""

    def __init__(self, world: World, client: Client) -> None:
        self.world = world
        self.cookies = {name: one.value for name, one in client.cookies.items()}
        self.id = self.create()
        assert self.call(f"/{self.id}/start").status_code == 200

    def create(self) -> str:
        choice = {"key": str(uuid4()), "type": "concepts", "length": "full", "fields": ["dsa"]}
        made: str = self.call("", choice).json()["id"]
        return made

    def call(
        self, path: str, body: Any = None, method: str = "POST", timeout: float = 30
    ) -> requests.Response:
        token = "a" * 32  # The cookie and the header only have to be the same.
        return requests.request(
            method,
            f"{self.world.address}/api/interviews{path}",
            json=body,
            cookies=self.cookies | {"csrftoken": token},
            headers={"X-CSRFToken": token},
            timeout=timeout,
        )

    def answer(self, turn: int, text: str = "The first.", timeout: float = 30) -> requests.Response:
        body = {"turn": turn, "text": text, "signals": SIGNALS}
        return self.call(f"/{self.id}/answers", body, timeout=timeout)

    def look(self) -> dict[str, Any]:
        state: dict[str, Any] = self.call(f"/{self.id}", method="GET").json()
        return state


@pytest.fixture
def asha(world: World, make_person: MakePerson) -> Person:
    return Person(world, browser(make_person("asha")))


def test_two_answers_for_the_same_turn_at_the_same_moment(asha: Person) -> None:
    texts = ("The first, from here.", "The first, from there.")
    for round_ in range(20):
        if round_ == 10:  # An interview has at most 15 turns.
            asha.id = asha.create()
            asha.call(f"/{asha.id}/start")
        Count.objects.all().delete()  # Nobody answers 40 times in a minute.
        number, barrier = round_ % 10 + 1, Barrier(2)

        def send(text: str, number: int = number, barrier: Barrier = barrier) -> int:
            barrier.wait(timeout=10)
            return asha.answer(number, text).status_code

        with ThreadPoolExecutor(2) as pool:
            statuses = list(pool.map(send, texts))
        assert sorted(statuses) == [200, 409]
        saved = Turn.objects.get(interview_id=asha.id, number=number)
        assert saved.answer == texts[statuses.index(200)]
        assert Turn.objects.filter(interview_id=asha.id).count() == number + 1


def test_the_work_goes_on_when_the_person_leaves(asha: Person, world: World) -> None:
    world.play("slow")
    with pytest.raises(requests.Timeout):
        asha.answer(1, timeout=0.5)
    state = asha.look()
    assert (state["state"], state["turns"][0]["answer"]) == ("thinking", "The first.")
    wait_for(lambda: asha.look()["state"] == "listening")
    assert len(asha.look()["turns"]) == 2


def test_a_server_that_is_killed_while_it_thinks(asha: Person, world: World) -> None:
    assert asha.answer(1).json()["state"] == "listening"
    world.play("hang")
    with pytest.raises(requests.Timeout):
        asha.answer(2, "The second.", timeout=1)
    world.kill()
    world.start()
    world.play("normal")
    state = asha.look()
    assert (state["state"], state["can_go_on"]) == ("thinking", False)
    assert state["turns"][1]["answer"] == "The second."
    assert asha.call(f"/{asha.id}/continue").status_code == 409
    Turn.objects.filter(number=2).update(claimed_at=timezone.now() - timedelta(seconds=61))
    assert asha.look()["can_go_on"] is True
    after = asha.call(f"/{asha.id}/continue")
    assert after.status_code == 200
    assert (after.json()["state"], len(after.json()["turns"])) == ("listening", 3)


def last_answer(asha: Person) -> dict[str, Any]:
    """No time is left, so the next answer is the last one."""
    Interview.objects.filter(id=asha.id).update(seconds_used=25 * 60)
    state: dict[str, Any] = asha.answer(1).json()
    return state


def report_of(asha: Person) -> dict[str, Any]:
    report: dict[str, Any] = asha.call(f"/{asha.id}/report", method="GET").json()
    return report


def test_the_last_answer_does_not_wait_for_the_report(asha: Person, world: World) -> None:
    """The server writes the report after its answer, and nobody has to ask for it."""
    world.play("slow_writer")
    assert last_answer(asha)["state"] == "finishing"
    early = report_of(asha)
    assert (early["state"], early["can_go_on"]) == ("finishing", False)
    assert (early["skills"][0]["score"], early["skills"][0]["reason"]) == (2, "")
    wait_for(lambda: report_of(asha)["state"] == "scored")
    assert report_of(asha)["skills"][0]["reason"]


def test_a_server_that_is_killed_while_it_writes(asha: Person, world: World) -> None:
    world.play("slow_writer")
    assert last_answer(asha)["state"] == "finishing"
    world.kill()
    world.start()
    world.play("normal")
    report = report_of(asha)
    assert (report["state"], report["can_go_on"]) == ("finishing", False)
    Report.objects.update(claimed_at=timezone.now() - timedelta(seconds=61))
    assert report_of(asha)["can_go_on"] is True
    assert asha.call(f"/{asha.id}/continue").json()["state"] == "scored"


def test_a_server_that_is_killed_while_the_person_thinks(asha: Person, world: World) -> None:
    """`ready` and `listening` wait for the person, so nothing is in the memory of the server."""
    ready = asha.create()
    before = asha.look()
    world.kill()
    world.start()
    after = asha.look()
    for state in (before, after):
        del state["seconds_left"], state["clock_runs_for"]
    assert after == before
    assert asha.answer(1).json()["state"] == "listening"
    started = asha.call(f"/{ready}/start")
    assert (started.status_code, started.json()["state"]) == (200, "listening")


def test_twenty_slow_answers_at_the_same_moment(world: World, make_person: MakePerson) -> None:
    """More than the connections in the pool: a request that waits for a model holds none."""
    people = [Person(world, browser(make_person(f"p{number}"))) for number in range(20)]
    world.play("slow")
    start = time.monotonic()
    with ThreadPoolExecutor(20) as pool:
        answers = list(pool.map(lambda one: one.answer(1), people))
    assert [one.status_code for one in answers] == [200] * 20
    assert {one.json()["state"] for one in answers} == {"listening"}
    assert time.monotonic() - start < 9  # One alone: 3 s, for the judge and the bridge.
