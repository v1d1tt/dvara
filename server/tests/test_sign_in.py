"""The sign-in with GitHub and Google. The two providers are fakes, the rest is real."""

from typing import Any
from urllib.parse import parse_qs, urlsplit

import pytest
from allauth.account.models import EmailAddress
from allauth.socialaccount.models import SocialAccount, SocialToken
from django.core import mail
from django.test import Client
from pytest_django import Settings

from accounts.models import Person, Session
from tests.conftest import REDIRECT, MakePerson, Providers, browser, come_back, go_to

pytestmark = pytest.mark.django_db

WAYS = ["github", "google"]


def error_in(address: str) -> str:
    return parse_qs(urlsplit(address).query)["error"][0]


@pytest.mark.parametrize("way", WAYS)
def test_a_first_sign_in_makes_a_newcomer(client: Client, providers: Providers, way: str) -> None:
    assert come_back(client, way, back="/sign-in?next=/teams") == "/sign-in?next=/teams"

    me = client.get("/api/me").json()
    assert me["email"] == "asha@example.com"
    assert me["name"] == "Asha Rao"
    assert me["is_complete"] is False
    label = {"github": "asha", "google": "asha@example.com"}[way]
    assert me["sign_ins"] == [{"way": way, "label": label}]


@pytest.mark.parametrize("way", WAYS)
def test_the_second_sign_in_finds_the_same_person(providers: Providers, way: str) -> None:
    come_back(Client(), way)
    # The person changed the name and the email at the provider. Here nothing changes.
    providers.github.update(login="asha-new", name="Another Name")
    providers.github_emails[0]["email"] = "new@example.com"
    providers.google.update(email="new@example.com", given_name="Another")
    second = Client()
    come_back(second, way)
    assert Person.objects.count() == 1
    me = second.get("/api/me").json()
    assert (me["name"], me["email"]) == ("Asha Rao", "asha@example.com")


@pytest.mark.parametrize(("first", "second"), [WAYS, WAYS[::-1]])
def test_an_email_of_the_other_provider_joins_nothing(
    providers: Providers, first: str, second: str
) -> None:
    come_back(Client(), first)
    client = Client()
    address = come_back(client, second)
    assert urlsplit(address).path == "/sign-in"
    assert error_in(address) == f"email_taken_{first}"
    assert client.get("/api/me").status_code == 401
    assert Person.objects.count() == 1
    assert SocialAccount.objects.count() == 1
    assert mail.outbox == []


@pytest.mark.parametrize("way", WAYS)
def test_capital_letters_in_the_email_are_the_same_email(providers: Providers, way: str) -> None:
    providers.github_emails[0]["email"] = "Asha@Example.COM"
    providers.google["email"] = "Asha@Example.COM"
    client = Client()
    come_back(client, way)
    assert client.get("/api/me").json()["email"] == "asha@example.com"
    other = next(one for one in WAYS if one != way)
    assert error_in(come_back(Client(), other)) == f"email_taken_{way}"


@pytest.mark.parametrize("way", WAYS)
def test_an_email_that_is_not_confirmed_does_not_count(providers: Providers, way: str) -> None:
    providers.github_emails[0]["verified"] = False
    providers.google["email_verified"] = False
    client = Client()
    assert error_in(come_back(client, way)) == f"no_email_{way}"
    assert Person.objects.count() == 0
    assert client.get("/api/me").status_code == 401


def test_the_public_email_of_a_github_profile_does_not_count(providers: Providers) -> None:
    providers.github["email"] = "victim@example.com"
    providers.github_emails.clear()
    assert error_in(come_back(Client(), "github")) == "no_email_github"
    assert Person.objects.count() == 0


@pytest.mark.parametrize("email", ["ünal@example.com", "a@exämple.com"])
def test_an_email_outside_ascii_does_not_count(providers: Providers, email: str) -> None:
    """Python and Postgres can make different small letters of it, and two emails can look alike."""
    providers.github_emails[0]["email"] = email
    assert error_in(come_back(Client(), "github")) == "no_email_github"
    assert Person.objects.count() == 0


def test_github_gives_the_main_confirmed_email_and_we_forget_the_others(
    providers: Providers,
) -> None:
    providers.github_emails[:] = [
        {"email": "old@example.com", "primary": False, "verified": True},
        {"email": "main@example.com", "primary": True, "verified": True},
        {"email": "typo@example.com", "primary": False, "verified": False},
    ]
    come_back(Client(), "github")
    assert Person.objects.get().email == "main@example.com"
    assert list(EmailAddress.objects.values_list("email", flat=True)) == ["main@example.com"]


def test_a_confirmed_second_email_counts_when_the_main_one_is_not(providers: Providers) -> None:
    providers.github_emails[:] = [
        {"email": "main@example.com", "primary": True, "verified": False},
        {"email": "old@example.com", "primary": False, "verified": True},
    ]
    come_back(Client(), "github")
    assert Person.objects.get().email == "old@example.com"


@pytest.mark.parametrize("way", WAYS)
def test_we_keep_a_label_and_no_profile_and_no_token(providers: Providers, way: str) -> None:
    providers.github.update(bio="secret", location="Pune", avatar_url="https://x.example/a.png")
    providers.google.update(picture="https://x.example/a.png", hd="example.com")
    label = {"github": "asha", "google": "asha@example.com"}[way]
    for _ in range(2):  # The package saves the profile again at each sign-in.
        come_back(Client(), way)
        assert SocialAccount.objects.get().extra_data == {"label": label}
    assert SocialToken.objects.count() == 0


@pytest.mark.parametrize(
    ("name", "saved"),
    [
        (None, ""),
        ("  Asha\u202e\x00 Rao\n ", "Asha Rao"),
        ("x" * 200, "x" * 80),
        ("<script>alert(1)</script>", "<script>alert(1)</script>"),
    ],
)
def test_a_strange_name_from_the_provider_is_no_error(
    providers: Providers, name: str | None, saved: str
) -> None:
    providers.github["name"] = name
    client = Client()
    come_back(client, "github")
    assert client.get("/api/me").json()["name"] == saved


def test_the_session_gets_a_new_id_at_the_sign_in(client: Client, providers: Providers) -> None:
    go_to(client, "github")
    before = client.cookies["sessionid"].value
    come_back(client, "github")
    assert client.cookies["sessionid"].value != before
    assert not Session.objects.filter(session_key=before).exists()


def test_the_session_knows_its_person_and_no_ip_address(providers: Providers) -> None:
    client = Client(REMOTE_ADDR="203.0.113.9", HTTP_USER_AGENT="A browser that nobody needs")
    come_back(client, "github")
    assert Session.objects.get().person == Person.objects.get()
    inside = str(dict(client.session))
    assert "github" in inside
    assert "203.0.113.9" not in inside
    assert "nobody needs" not in inside


@pytest.mark.parametrize(
    "back",
    [
        "https://evil.example",
        "https://evil.example/sign-in",
        "//evil.example",
        "/\\evil.example",
        "\\\\evil.example",
        "https://evil.vercel.app",
        "http://testserver/sign-in",
        "javascript:alert(1)",
        " //evil.example",
        "/\t/evil.example",
        "teams",
    ],
)
def test_the_way_back_stays_on_our_site(client: Client, providers: Providers, back: str) -> None:
    answer = go_to(client, "github", back)
    assert answer.status_code == 302
    where = urlsplit(answer["Location"])
    assert (where.netloc, where.path) == ("testserver", "/sign-in")


def test_the_way_to_the_provider_asks_for_little_and_uses_pkce(
    client: Client, providers: Providers
) -> None:
    github = parse_qs(urlsplit(go_to(client, "github")["Location"]).query)
    google = parse_qs(urlsplit(go_to(client, "google")["Location"]).query)
    assert github["scope"] == ["user:email"]
    assert set(google["scope"][0].split()) == {"openid", "email", "profile"}
    for asked in (github, google):
        assert asked["code_challenge_method"] == ["S256"]
        assert "s" not in asked  # The secret stays on the server.


def test_behind_the_host_the_provider_sends_the_person_back_with_https(
    client: Client, providers: Providers
) -> None:
    form = {"provider": "github", "callback_url": "/sign-in", "process": "login"}
    answer = client.post(
        REDIRECT, form, headers={"X-Forwarded-Proto": "https", "Host": "testserver"}
    )
    back = parse_qs(urlsplit(answer["Location"]).query)["redirect_uri"]
    assert back == ["https://testserver/accounts/github/login/callback/"]


@pytest.mark.parametrize("way", WAYS)
@pytest.mark.parametrize(
    "query", [{}, {"code": "c"}, {"code": "c", "state": "guess"}, {"error": "x", "state": "g"}]
)
def test_a_callback_that_we_did_not_start_goes_to_our_page(
    client: Client, providers: Providers, way: str, query: dict[str, str]
) -> None:
    answer = client.get(f"/accounts/{way}/login/callback/", query)
    assert answer.status_code == 302
    assert answer["Location"].startswith("http://testserver/sign-in?error=")
    assert Person.objects.count() == 0


def test_no_at_the_provider_is_an_own_message(client: Client, providers: Providers) -> None:
    state = parse_qs(urlsplit(go_to(client, "github")["Location"]).query)["state"][0]
    answer = client.get(
        "/accounts/github/login/callback/", {"error": "access_denied", "state": state}
    )
    assert error_in(answer["Location"]) == "cancelled"


@pytest.mark.parametrize("way", WAYS)
def test_without_keys_the_way_is_not_ready(client: Client, way: str) -> None:
    ways = client.get("/api/sign-in").json()["ways"]
    assert {"way": way, "ready": False} in ways
    for answer in (go_to(client, way), client.get(f"/accounts/{way}/login/callback/")):
        assert answer.status_code == 302
        assert error_in(answer["Location"]) == "not_ready"


def test_the_page_learns_which_ways_are_ready(client: Client, settings: Settings) -> None:
    google = settings.SOCIALACCOUNT_PROVIDERS["google"]
    ready = {**google, "APPS": [{"client_id": "a", "secret": "b", "key": ""}]}
    settings.SOCIALACCOUNT_PROVIDERS = {**settings.SOCIALACCOUNT_PROVIDERS, "google": ready}
    assert client.get("/api/sign-in").json() == {
        "who": "nobody",
        "ways": [{"way": "github", "ready": False}, {"way": "google", "ready": True}],
    }


def connect(client: Client, way: str) -> str:
    return come_back(client, way, back="/settings", process="connect")


def signed_in_with(way: str, make_person: MakePerson) -> tuple[Person, Client]:
    person = make_person("asha")
    SocialAccount.objects.create(user=person, provider=way, uid="own", extra_data={"login": "a"})
    return person, browser(person)


def test_a_person_adds_the_second_way_also_with_another_email(
    providers: Providers, make_person: MakePerson
) -> None:
    person, client = signed_in_with("github", make_person)
    providers.google["email"] = "work@example.com"
    assert connect(client, "google") == "/settings"
    assert [one["way"] for one in client.get("/api/me").json()["sign_ins"]] == WAYS
    other = Client()
    come_back(other, "google")
    assert other.get("/api/me").json()["email"] == person.email


def test_a_way_of_somebody_else_cannot_be_taken(
    providers: Providers, make_person: MakePerson
) -> None:
    ravi = make_person("ravi")
    SocialAccount.objects.create(user=ravi, provider="google", uid="g1")
    _, client = signed_in_with("github", make_person)
    assert "error=" in connect(client, "google")
    assert SocialAccount.objects.get(uid="g1").user == ravi


def test_only_one_account_of_each_provider(providers: Providers, make_person: MakePerson) -> None:
    _, client = signed_in_with("google", make_person)
    assert error_in(connect(client, "google")) == "one_for_each_way"
    assert SocialAccount.objects.count() == 1


def test_a_newcomer_and_a_stranger_cannot_add_a_way(providers: Providers) -> None:
    newcomer = Person.objects.create_user("new@example.com")
    assert error_in(connect(browser(newcomer), "google")) == "finish_first"
    answer: Any = go_to(Client(), "google", "/settings", "connect")
    assert answer.status_code in {302, 401}
    if answer.status_code == 302:
        assert "error=" in connect(Client(), "google")
    assert SocialAccount.objects.count() == 0


def test_a_way_can_go_but_never_the_last_one(make_person: MakePerson) -> None:
    person, client = signed_in_with("github", make_person)
    refused = client.delete("/api/me/sign-ins/github")
    assert (refused.status_code, refused.json()) == (409, {"code": "last_way"})
    assert client.delete("/api/me/sign-ins/google").status_code == 404

    SocialAccount.objects.create(user=person, provider="google", uid="g")
    answer = client.delete("/api/me/sign-ins/github")
    assert [one["way"] for one in answer.json()["sign_ins"]] == ["google"]
    assert client.delete("/api/me/sign-ins/google").status_code == 409
    assert client.delete("/api/me/sign-ins/twitter").status_code == 422
