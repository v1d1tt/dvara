"""The own account at OpenRouter: the way there and back, the saved key, and who pays."""

import base64
import hashlib
import json
import logging
from datetime import timedelta
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlsplit
from uuid import uuid4

import httpx
import pytest
from django.conf import settings as used_settings
from django.test import Client
from django.utils import timezone

from accounts.models import Person, Session
from ai.models import GEMMA, OWN_GEMMA, OWN_GPT_OSS
from interviews.models import Interview
from limits import budget
from limits.address import hidden
from limits.models import ModelState, Reservation, Start, Used
from own_accounts.models import Connecting, OwnAccount
from own_accounts.secret import decrypt, encrypt
from teams.models import Team
from tests.conftest import MakePerson, browser
from tests.fake_ai import FakeAI, status
from tests.room import Room
from tests.setup import CV, good, send
from tests.test_me import rows_with
from tests.test_rights import make_team

pytestmark = pytest.mark.django_db(transaction=True)

JSON = "application/json"
KEY = "sk-or-v1-a-known-false-key-for-the-search-7Qz9"
PATH = "/api/me/own-account"
OWN_DOWN = {OWN_GEMMA: [status(500)], OWN_GPT_OSS: [status(500)]}


class OpenRouter:
    """Stands for the page and the key service of OpenRouter."""

    def __init__(self) -> None:
        self.calls: list[dict[str, str]] = []
        self.answer: httpx.Response | Exception = httpx.Response(200, json={"key": KEY})

    def handle(self, _: object, request: httpx.Request) -> httpx.Response:
        assert str(request.url) == "https://openrouter.ai/api/v1/auth/keys"
        self.calls.append(json.loads(request.read()))
        if isinstance(self.answer, Exception):
            raise self.answer
        return self.answer


@pytest.fixture(autouse=True)
def router(monkeypatch: pytest.MonkeyPatch) -> OpenRouter:
    fake = OpenRouter()
    monkeypatch.setattr(httpx.HTTPTransport, "handle_request", lambda *call: fake.handle(*call))
    return fake


@pytest.fixture
def asha(make_person: MakePerson) -> Person:
    return make_person("asha")


def leave(client: Client, path: str = PATH) -> dict[str, str]:
    """What the button does. Gives the values in the address at OpenRouter."""
    answer = client.post(path)
    assert answer.status_code == 200, answer.content
    address = urlsplit(answer.json()["address"])
    assert f"{address.scheme}://{address.netloc}{address.path}" == "https://openrouter.ai/auth"
    return {name: values[0] for name, values in parse_qs(address.query).items()}


def come_back(client: Client, way_back: str, code: str = "the-code") -> str:
    """OpenRouter adds its code. Gives the page on which the person lands."""
    answer = client.get(f"{way_back}&code={code}")
    assert answer.status_code == 302, answer.content
    return str(answer["Location"])


def connect(person: Person) -> Client:
    client = browser(person)
    assert come_back(client, leave(client)["callback_url"]) == "/settings?own_account=connected"
    return client


# The way there and back


def test_the_way_to_openrouter_and_back(asha: Person, router: OpenRouter) -> None:
    client = browser(asha)
    assert client.get("/api/me").json()["own_account"] is None
    sent = leave(client)
    assert sent["code_challenge_method"] == "S256"
    assert sent["callback_url"].startswith("http://testserver/api/me/own-account/callback?value=")
    assert come_back(client, sent["callback_url"]) == "/settings?own_account=connected"
    [call] = router.calls
    digest = hashlib.sha256(call["code_verifier"].encode()).digest()
    assert base64.urlsafe_b64encode(digest).decode().rstrip("=") == sent["code_challenge"]
    assert call["code"] == "the-code"
    assert call["code_verifier"] not in json.dumps(sent)
    assert client.get("/api/me").json()["own_account"] == {"last_four": "7Qz9", "works": True}


def test_the_return_works_only_once(asha: Person, router: OpenRouter) -> None:
    client = browser(asha)
    way_back = leave(client)["callback_url"]
    come_back(client, way_back)
    OwnAccount.objects.all().delete()
    assert come_back(client, way_back) == "/settings?own_account=failed"
    assert len(router.calls) == 1
    assert not OwnAccount.objects.exists()


def test_the_return_works_only_in_the_session_that_began_it(
    asha: Person, make_person: MakePerson, router: OpenRouter
) -> None:
    client, same_person, mia = browser(asha), browser(asha), browser(make_person("mia"))
    way_back = leave(client)["callback_url"]
    leave(mia)
    for stranger in (mia, same_person):
        assert come_back(stranger, way_back) == "/settings?own_account=failed"
    assert Client().get(f"{way_back}&code=c").status_code == 401
    assert router.calls == []
    # The tries of the others did not use it up.
    assert come_back(client, way_back) == "/settings?own_account=connected"


def test_the_return_ends_after_ten_minutes(asha: Person, router: OpenRouter) -> None:
    client = browser(asha)
    way_back = leave(client)["callback_url"]
    Connecting.objects.update(began_at=timezone.now() - timedelta(minutes=10, seconds=1))
    assert come_back(client, way_back) == "/settings?own_account=failed"
    assert router.calls == []


def test_a_new_try_and_a_sign_out_end_the_old_one(asha: Person, router: OpenRouter) -> None:
    client = browser(asha)
    first, second = leave(client)["callback_url"], leave(client)["callback_url"]
    assert come_back(client, first) == "/settings?own_account=failed"
    Session.objects.all().delete()
    assert not Connecting.objects.exists()
    assert client.get(f"{second}&code=c").status_code == 401


@pytest.mark.parametrize("query", ["", "?value=", "?value=x&code=y", "?code=y"])
def test_a_direct_call_of_the_return(asha: Person, router: OpenRouter, query: str) -> None:
    client = browser(asha)
    leave(client)
    assert client.get(f"{PATH}/callback{query}")["Location"] == "/settings?own_account=failed"
    assert router.calls == []


@pytest.mark.parametrize(
    "answer",
    [
        httpx.Response(403, json={"error": "expired"}),
        httpx.Response(200, json={}),
        httpx.Response(200, json=[KEY]),
        httpx.Response(200, json={"key": ""}),
        httpx.Response(200, json={"key": 7}),
        httpx.Response(200, text="<html>"),
        httpx.ConnectError("no way"),
    ],
)
def test_openrouter_gives_no_key(
    asha: Person, router: OpenRouter, answer: httpx.Response | Exception
) -> None:
    connect(asha)
    router.answer = answer
    client = browser(asha)
    assert come_back(client, leave(client)["callback_url"]) == "/settings?own_account=failed"
    # The old one stays.
    assert client.get("/api/me").json()["own_account"]["last_four"] == "7Qz9"


def test_a_person_who_says_no_comes_back_without_a_code(asha: Person, router: OpenRouter) -> None:
    client = browser(asha)
    answer = client.get(leave(client)["callback_url"])
    assert answer["Location"] == "/settings?own_account=failed"
    assert router.calls == []


# The team


def test_only_the_owner_connects_the_team(make_person: MakePerson, router: OpenRouter) -> None:
    asha, ravi = make_person("asha"), make_person("ravi")
    team = make_team("Blue", asha, ravi)
    path, page = f"/api/teams/{team.id}/own-account", f"/teams/{team.id}"
    owner, recruiter = browser(asha), browser(ravi)
    way_back = leave(owner, path)["callback_url"]
    assert come_back(owner, way_back) == f"{page}?own_account=connected"
    seen = [one.get(f"/api/teams/{team.id}").json()["own_account"] for one in (owner, recruiter)]
    assert seen == [{"last_four": "7Qz9", "works": True}, {"last_four": "", "works": True}]
    # It is the account of the team, not of the person.
    assert owner.get("/api/me").json()["own_account"] is None
    assert recruiter.delete(path).status_code == 403
    assert owner.delete(path).status_code == 204
    assert not OwnAccount.objects.exists()


def test_somebody_who_lost_the_team_on_the_way(make_person: MakePerson, router: OpenRouter) -> None:
    asha, ravi = make_person("asha"), make_person("ravi")
    team = make_team("Blue", asha, ravi)
    owner = browser(asha)
    way_back = leave(owner, f"/api/teams/{team.id}/own-account")["callback_url"]
    Team.objects.update(owner=ravi)
    assert come_back(owner, way_back) == f"/teams/{team.id}?own_account=failed"
    assert not OwnAccount.objects.exists()


# The saved key


def test_the_key_is_bound_to_its_row_and_its_owner(asha: Person, make_person: MakePerson) -> None:
    connect(asha)
    connect(make_person("mia"))
    mine, other = OwnAccount.objects.get(person=asha), OwnAccount.objects.exclude(person=asha).get()
    assert mine.key() == other.key() == KEY
    assert bytes(mine.encrypted_key) != bytes(other.encrypted_key)
    OwnAccount.objects.filter(id=mine.id).update(encrypted_key=other.encrypted_key)
    mine.refresh_from_db()
    assert mine.key() is None
    assert browser(asha).get("/api/me").json()["own_account"] == {
        "last_four": "7Qz9",
        "works": False,
    }
    # The whole row with another owner.
    OwnAccount.objects.filter(id=mine.id).delete()
    OwnAccount.objects.filter(id=other.id).update(person=asha)
    assert OwnAccount.objects.get().key() is None


def test_encryption(monkeypatch: pytest.MonkeyPatch) -> None:
    one, two = encrypt("text", "here"), encrypt("text", "here")
    assert one != two
    assert decrypt(one, "here") == "text"
    assert decrypt(one, "there") is None
    for broken in (b"", one[:12], one[:-1], bytes([one[0] ^ 1]) + one[1:], one[:-1] + b"x"):
        assert decrypt(broken, "here") is None
    monkeypatch.setattr(used_settings, "SECRET_KEY", "a new one")
    assert decrypt(one, "here") is None


def test_the_key_is_in_no_answer_no_log_and_no_table(
    asha: Person, ai: FakeAI, caplog: pytest.LogCaptureFixture
) -> None:
    with caplog.at_level(logging.DEBUG):
        client = connect(asha)
        room = Room(asha)
        ai.plays = OWN_DOWN
        room.answer()
        ai.plays = {}
        ai.shown = {1: 1}
        room.post("continue")
        pages = [
            client.get(path).content.decode()
            for path in ("/api/me", "/api/interviews", "/api/interviews/choices", "/api/teams")
        ]
    assert ai.calls[-1][2].headers["authorization"] == f"Bearer {KEY}"
    everything = "".join(pages) + json.dumps(room.state) + caplog.text
    everything += repr(OwnAccount.objects.get().__dict__)
    assert len(caplog.records) > 5
    for part in (KEY, KEY[:-4], "known-false-key"):
        assert part not in everything
    assert rows_with("known-false-key") == []


def test_the_key_is_not_in_the_page_files() -> None:
    """The browser never gets it, so no page has a place for it."""
    source = Path(__file__).parents[2] / "web" / "src"
    words = [p.name for p in source.rglob("*.ts*") if "sk-or" in p.read_text()]
    assert words == []


# The interview


def test_an_interview_on_the_own_account(asha: Person, ai: FakeAI) -> None:
    connect(asha)
    Used.objects.create(day=budget.today(), group="students", units=budget.STUDENTS.units)
    room = Room(asha)  # The empty pot does not matter.
    assert room.state["own_account"] is True
    ai.shown = {1: 1}
    assert room.answer() == 200
    assert room.asked["bridge"] == ai.sentence
    assert [model for model, _, _ in ai.calls] == [OWN_GEMMA, OWN_GEMMA]
    for _, body, request in ai.calls:
        assert str(request.url) == "https://openrouter.ai/api/v1/chat/completions"
        assert request.headers["authorization"] == f"Bearer {KEY}"
        assert body["provider"] == {"data_collection": "deny", "zdr": True}
        assert body["reasoning"] == {"enabled": False}
    assert not Reservation.objects.exists()
    assert not Start.objects.exists()
    assert Used.objects.get().units == budget.STUDENTS.units


def test_the_backup_of_the_own_account(asha: Person, ai: FakeAI) -> None:
    connect(asha)
    ai.plays = {OWN_GEMMA: [status(503)]}
    room = Room(asha)
    room.answer()
    assert ai.models == [OWN_GEMMA, OWN_GPT_OSS]
    assert ai.calls[-1][1]["reasoning"] == {"effort": "low"}
    assert room.turn == 2
    # Trouble of one account says nothing about our models.
    assert not ModelState.objects.exists()


def test_a_removed_key_stops_a_running_interview_at_once(asha: Person, ai: FakeAI) -> None:
    client = connect(asha)
    room = Room(asha)
    room.answer()
    calls = len(ai.calls)
    assert client.delete(PATH).status_code == 204
    assert room.answer("The next answer.") == 200
    # The answer is safe, no model saw it, and no free unit paid for it.
    assert (room.state["state"], room.state["can_go_on"]) == ("thinking", True)
    assert room.state["own_account_problem"] == "removed"
    assert room.saved(2).answer == "The next answer."
    assert room.post("continue") == 200
    assert room.state["own_account_problem"] == "removed"
    assert len(ai.calls) == calls
    # Only the word of the person brings it to the free units.
    assert (
        room.client.put(f"/api/interviews/{room.id}/payer", {"own_account": False}, JSON).json()[
            "own_account"
        ]
        is False
    )
    assert room.post("continue") == 200
    assert room.turn == 3
    assert ai.models[-1] != OWN_GEMMA
    assert (Reservation.objects.count(), Start.objects.count()) == (1, 1)


@pytest.mark.parametrize(
    ("code", "problem"), [(401, "refused"), (402, "no_money"), (403, ""), (429, ""), (503, "")]
)
def test_the_page_learns_why_the_own_account_stopped(
    asha: Person, ai: FakeAI, code: int, problem: str
) -> None:
    connect(asha)
    ai.plays = {OWN_GEMMA: [status(code)], OWN_GPT_OSS: [status(code)]}
    room = Room(asha)
    room.answer()
    assert room.state["can_go_on"]
    assert room.state["own_account_problem"] == problem
    assert GEMMA not in ai.models
    ai.plays = {}
    room.post("continue")
    assert room.state["own_account_problem"] == ""


def pay(room: Room, own_account: bool) -> tuple[int, dict[str, Any]]:
    body = {"own_account": own_account}
    answer = room.client.put(f"/api/interviews/{room.id}/payer", body, JSON)
    return answer.status_code, answer.json()


def test_the_change_to_the_own_account_gives_the_units_back(asha: Person, ai: FakeAI) -> None:
    room = Room(asha)
    assert pay(room, True) == (409, {"code": "no_own_account"})
    assert Reservation.objects.count() == 1
    connect(asha)
    status_, state = pay(room, True)
    assert (status_, state["own_account"]) == (200, True)
    assert not Reservation.objects.exists()
    room.answer()
    assert ai.models == [OWN_GEMMA]


@pytest.mark.limits
def test_the_change_to_the_free_units_follows_the_limits(asha: Person, ai: FakeAI) -> None:
    connect(asha)
    room = Room(asha)
    Used.objects.create(day=budget.today(), group="students", units=budget.STUDENTS.units)
    assert pay(room, False)[0] == 429
    assert Interview.objects.get().own_account is True
    Used.objects.all().delete()
    for _ in range(2):
        Start.objects.create(
            day=budget.today(),
            who=hidden("person", asha.email),
            kind="interview",
            interview=uuid4().hex,
        )
    status_, body = pay(room, False)
    assert (status_, body["code"]) == (429, "limit_interview")


def test_the_payer_before_the_start(asha: Person, ai: FakeAI) -> None:
    client = connect(asha)
    room = Room(asha, start=False)
    assert pay(room, False)[1]["own_account"] is False
    assert not Reservation.objects.exists()
    assert pay(room, True)[1]["own_account"] is True
    client.delete(PATH)
    answer = client.post(f"/api/interviews/{room.id}/start")
    assert (answer.status_code, answer.json()) == (409, {"code": "no_own_account"})
    assert room.look()["state"] == "ready"


def test_deleting_the_account_deletes_the_key(asha: Person) -> None:
    connect(asha).delete("/api/me", {"word": "delete"}, JSON)
    assert not OwnAccount.objects.exists()


# The setup and the questions about the own work


def test_the_own_account_pays_for_the_facts_and_the_questions(asha: Person, ai: FakeAI) -> None:
    client = connect(asha)
    good(send(client, "PUT", "cv", {"text": CV}))
    body = {"key": str(uuid4()), "type": "cv", "length": "full"}
    made = client.post("/api/interviews", body, "application/json").json()["id"]
    assert client.post(f"/api/interviews/{made}/start").json()["state"] == "listening"
    assert len(ai.calls) == 5
    for _, _, request in ai.calls:
        assert request.url.host == "openrouter.ai"
        assert request.headers["authorization"] == f"Bearer {KEY}"
    # No free unit and no free source.
    assert not Used.objects.exists()
    assert list(Start.objects.values_list("kind", flat=True)) == ["own_facts"]
