"""A person in the interview room, for the tests. All calls go through the real routes."""

from typing import Any
from uuid import uuid4

from django.db import connection
from django.test import Client

from accounts.models import Person
from interviews.graph_tables import TABLES
from interviews.models import Interview, Turn
from tests.conftest import browser

SIGNALS = {
    "away_times": 0,
    "away_seconds": 0,
    "pasted_characters": 0,
    "first_character_seconds": 2,
}
# The first question of each test is `os.deadlock`. Point 4 is its why point.
OUTLINE = ["os.deadlock", "dsa.hash-map", "dsa.big-o", "dsa.recursion", "dsa.binary-search"]


class Room:
    def __init__(
        self, person: Person, length: str = "short", start: bool = True, type: str = "concepts"
    ) -> None:
        self.person = person
        self.client: Client = browser(person)
        fields = ["os", "dsa"] if type == "concepts" else []
        body = {"key": str(uuid4()), "type": type, "length": length, "fields": fields}
        made = self.client.post("/api/interviews", body, "application/json")
        assert made.status_code == 200, made.content
        self.state: dict[str, Any] = made.json()
        self.id: str = self.state["id"]
        if start:
            assert self.post("start") == 200

    def post(self, path: str, body: object = None) -> int:
        """Gives the status. `state` is the state in the answer, if there is one."""
        address = f"/api/interviews/{self.id}/{path}"
        answer = self.client.post(address, body, "application/json")
        if answer.status_code in (200, 409):
            self.state = answer.json()
        return answer.status_code

    def answer(
        self, text: str | None = "Both wait. Each holds a lock.", turn: int = 0, **signals: int
    ) -> int:
        """Answers the open question. `None` is a skip."""
        words = {"skip": True} if text is None else {"text": text}
        body = {"turn": turn or self.turn, "signals": SIGNALS | signals, **words}
        return self.post("answers", body)

    def look(self) -> dict[str, Any]:
        state: dict[str, Any] = self.client.get(f"/api/interviews/{self.id}").json()
        self.state = state
        return state

    def report(self) -> dict[str, Any]:
        answer = self.client.get(f"/api/interviews/{self.id}/report")
        assert answer.status_code == 200, answer.content
        report: dict[str, Any] = answer.json()
        return report

    @property
    def turn(self) -> int:
        return len(self.state["turns"])

    @property
    def asked(self) -> dict[str, Any]:
        """The newest question."""
        newest: dict[str, Any] = self.state["turns"][-1]
        return newest

    @property
    def kind(self) -> str:
        """The kind of the newest question. Only the database says it. Empty: a main question."""
        return self.saved(self.turn).question.follow_up

    @property
    def row(self) -> Interview:
        return Interview.objects.get(id=self.id)

    def saved(self, number: int) -> Turn:
        return Turn.objects.get(interview_id=self.id, number=number)

    @property
    def threads(self) -> int:
        return graph_rows(self.id)


def graph_rows(interview_id: str = "") -> int:
    """The rows of LangGraph, for one interview or for all."""
    with connection.cursor() as cursor:
        count = 0
        for table in TABLES:
            cursor.execute(
                f"SELECT count(*) FROM {table} WHERE %s IN ('', thread_id)",  # noqa: S608
                [interview_id],
            )
            count += sum(row[0] for row in cursor.fetchall())
        return count
