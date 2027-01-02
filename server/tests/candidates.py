"""A candidate with a link, for the tests. All calls go through the real routes."""

from datetime import timedelta
from typing import Any
from uuid import uuid4

from django.test import Client
from django.utils import timezone

from hiring import consent
from hiring.models import Invite
from interviews.models import Interview
from tests.room import Room
from tests.test_hiring import World, address, guide, question, save

JSON = "application/json"
COOKIE = "interview"


def easy(text: str, **more: Any) -> dict[str, Any]:
    """A question with a harder and an easier one."""
    return (
        question(text)
        | {
            "harder": {"question": "And at scale?", "reference": "Split.", "points": ["a", "b"]},
            "easier": {"question": "What is a list?", "points": [1]},
        }
        | more
    )


TWO = guide(easy("How does an index work?"), easy("What is a lock?"))


def ready(world: World, content: dict[str, Any] = TWO, **more: Any) -> dict[str, Any]:
    """An opening whose guide has no gap."""
    opening = world.new(contact_line="hr@blue.example", next_steps="We write to you.", **more)
    answer = save(world.owner, opening, content, 1)
    assert answer.status_code == 200, answer.content
    return dict(answer.json())


def in_days(days: float) -> str:
    return (timezone.now() + timedelta(days=days)).isoformat()


def invite(world: World, opening: dict[str, Any], **more: Any) -> Any:
    body = {"key": str(uuid4()), "label": "Candidate 1", "ends_at": in_days(7)} | more
    return world.recruiter.post(address(opening, "/invites"), body, JSON)


def link(world: World, opening: dict[str, Any], **more: Any) -> dict[str, Any]:
    answer = invite(world, opening, **more)
    assert answer.status_code == 200, answer.content
    return dict(answer.json())


def candidates(world: World, opening: dict[str, Any]) -> list[dict[str, Any]]:
    return list(world.recruiter.get(address(opening, "/candidates")).json())


def change(world: World, one: dict[str, Any], **body: Any) -> Any:
    return world.recruiter.patch(f"/api/invites/{one['invite']}", body, JSON)


def attempt(world: World, one: dict[str, Any], **more: Any) -> Any:
    body = {"key": str(uuid4()), "reason": "The network was down", "ends_at": in_days(7)} | more
    return world.recruiter.post(f"/api/invites/{one['invite']}/attempts", body, JSON)


class Guest(Room):
    """The browser of a candidate."""

    def __init__(self, token: str, name: str = "Asha Rao", until: str = "start") -> None:
        self.token = token
        self.name = name
        self.client = Client()
        self.id = ""
        self.state: dict[str, Any] = {}
        if until in ("consent", "start"):
            assert self.agree().status_code == 200
        if until == "start":
            assert self.post("start") == 200

    def send(self, path: str, **more: Any) -> Any:
        answer = self.client.post(f"/api/candidate/{path}", {"token": self.token} | more, JSON)
        if answer.status_code == 200:
            self.id = answer.json()["interview"] or ""
        return answer

    def open(self) -> Any:
        return self.send("open")

    def agree(self, **more: Any) -> Any:
        body = {"name": self.name, "version": consent.VERSION, "agree": True} | more
        return self.send("consent", **body)

    def decline(self) -> int:
        return int(self.send("decline").status_code)

    def add_cv(self, text: str) -> int:
        return int(self.client.put("/api/candidate/cv", {"text": text}, JSON).status_code)

    def finish(self) -> None:
        while self.state["state"] not in ("finishing", "scored"):
            assert self.answer(None) == 200

    @property
    def invite(self) -> Invite:
        return Invite.objects.get(interview__id=self.id)

    @property
    def row(self) -> Interview:
        return Interview.objects.get(id=self.id)
