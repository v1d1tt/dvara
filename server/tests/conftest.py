import json
from collections.abc import Callable, Iterator
from typing import Any
from urllib.parse import parse_qs, urlsplit

import httpx
import jwt
import pytest
import requests
from django.core.cache import cache
from django.test import Client
from django.utils import timezone
from pytest_django import Settings

from accounts.models import Person
from accounts.sign_in import SignInAdapter
from limits import budget, rates
from tests.fake_ai import FakeAI

type MakePerson = Callable[[str], Person]


@pytest.fixture
def make_person(db: None) -> MakePerson:
    """A complete person: `make_person("asha")` has the email asha@example.com."""

    def make(name: str) -> Person:
        person = Person.objects.create_user(f"{name}@example.com", name=name.title())
        person.adult_confirmed_at = timezone.now()
        person.save()
        return person

    return make


@pytest.fixture(autouse=True)
def ai(monkeypatch: pytest.MonkeyPatch, settings: Settings) -> FakeAI:
    """No test reaches a real model. `ai` decides what the made-up ones answer."""
    settings.GEMINI_API_KEY = "gemini-key"
    settings.CLOUDFLARE_ACCOUNT_ID = "account"
    settings.CLOUDFLARE_API_TOKEN = "cloudflare-token"
    fake = FakeAI()
    monkeypatch.setattr(
        httpx.AsyncHTTPTransport, "handle_async_request", lambda *call: fake.handle(*call)
    )
    return fake


@pytest.fixture(autouse=True)
def far_limits(request: pytest.FixtureRequest, monkeypatch: pytest.MonkeyPatch) -> None:
    """A test clicks faster than a person, and one person does a lot in it. The tests of the limits
    have the mark `limits`: they use the real numbers."""
    cache.clear()
    if "limits" not in request.keywords:
        for numbers in (rates.CALLS, budget.STARTS):
            for name in numbers:
                monkeypatch.setitem(numbers, name, 100_000)  # type: ignore[misc]


def browser(person: Person | None = None, **options: Any) -> Client:
    """A browser of its own, signed in when there is a person."""
    client = Client(**options)
    if person:
        client.force_login(person)
    return client


class Answer(requests.Response):
    def __init__(self, body: object, status: int = 200) -> None:
        super().__init__()
        self.status_code = status
        self.headers["content-type"] = "application/json"
        self._content = json.dumps(body).encode()


class Providers:
    """GitHub and Google for the tests. Set what they know about the person who signs in."""

    def __init__(self) -> None:
        self.github: dict[str, Any] = {"id": 1, "login": "asha", "name": "Asha Rao"}
        self.github_emails: list[dict[str, Any]] = [
            {"email": "asha@example.com", "primary": True, "verified": True}
        ]
        self.google: dict[str, Any] = {
            "sub": "g1",
            "email": "asha@example.com",
            "email_verified": True,
            "given_name": "Asha",
            "family_name": "Rao",
        }
        self.calls: list[tuple[str, dict[str, Any]]] = []

    def request(self, method: str, url: str, **more: Any) -> Answer:
        self.calls.append((url, more))
        match url:
            case "https://github.com/login/oauth/access_token":
                return Answer({"access_token": "from-github"})
            case "https://api.github.com/user":
                return Answer(self.github)
            case "https://api.github.com/user/emails":
                return Answer(self.github_emails)
            case "https://oauth2.googleapis.com/token":
                claims = {
                    "iss": "https://accounts.google.com",
                    "aud": "google-id",
                    "exp": 9_999_999_999,
                    **self.google,
                }
                token = jwt.encode(claims, "x" * 32, algorithm="HS256")
                return Answer({"access_token": "from-google", "id_token": token})
        raise AssertionError(f"unexpected call to {url}")

    def get(self, url: str, **more: Any) -> Answer:
        return self.request("GET", url, **more)

    def __enter__(self) -> "Providers":
        return self

    def __exit__(self, *_: object) -> None:
        pass


@pytest.fixture
def providers(monkeypatch: pytest.MonkeyPatch, settings: Settings) -> Iterator[Providers]:
    ways = {
        name: {**way, "APPS": [{"client_id": f"{name}-id", "secret": "s", "key": ""}]}
        for name, way in settings.SOCIALACCOUNT_PROVIDERS.items()
    }
    settings.SOCIALACCOUNT_PROVIDERS = ways
    fake = Providers()
    monkeypatch.setattr(SignInAdapter, "get_requests_session", lambda self: fake)
    yield fake


REDIRECT = "/_allauth/browser/v1/auth/provider/redirect"


def go_to(client: Client, way: str, back: str = "/sign-in", process: str = "login") -> Any:
    """What the button 'Sign in with ...' does."""
    return client.post(REDIRECT, {"provider": way, "callback_url": back, "process": process})


def come_back(client: Client, way: str, back: str = "/sign-in", process: str = "login") -> str:
    """The whole way: to the provider, 'yes' there, and back. Gives the address at the end."""
    leave = go_to(client, way, back, process)
    assert leave.status_code == 302, leave.content
    state = parse_qs(urlsplit(leave["Location"]).query)["state"][0]
    answer = client.get(f"/accounts/{way}/login/callback/", {"code": "c", "state": state})
    assert answer.status_code == 302, answer.content
    return str(answer["Location"])
