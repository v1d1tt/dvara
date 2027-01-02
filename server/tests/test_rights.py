"""Who can call what. The list of routes comes from the API, so a new route is tested too."""

import re
from dataclasses import dataclass
from datetime import timedelta
from uuid import uuid4

import pytest
from django.db import transaction
from django.test import Client
from django.utils.timezone import now

from accounts.models import Person
from config.api import api
from config.schemas import Input
from hiring.models import Candidate, Invite, Opening
from interviews.models import Interview
from interviews.steps import create
from practice.models import Fact, Repo
from teams.models import MemberInvite, Membership, Team
from tests.conftest import MakePerson, browser
from tests.test_routes import operations_of, who_can_call

pytestmark = pytest.mark.django_db

ROUTES = sorted(
    (method, f"/{start}{path}".replace("//", "/"), who_can_call(operation))
    for start, path, operation in operations_of(api)
    for method in operation.methods
)
NAMES = [f"{method} {path}" for method, path, _ in ROUTES]
WRITES = [(method, path) for method, path, _ in ROUTES if method != "GET"]


@dataclass
class World:
    """Two teams. `asha` owns Blue and `ravi` is a recruiter there. `mia` owns Red. The interview
    belongs to `asha`, and no team sees it."""

    blue: Team
    asha: Person
    ravi: Person
    mia: Person
    invite: MemberInvite
    interview: Interview
    opening: Opening
    repo: Repo
    fact: Fact
    candidate_invite: Invite

    def address(self, path: str, person: Person) -> str:
        ids = {"team": self.blue.id, "person": person.id, "invite": self.invite.id}
        ids["interview"] = self.interview.id
        if path.startswith("/api/invites/"):
            ids["invite"] = self.candidate_invite.id
        ids |= {"opening": self.opening.id, "repo": self.repo.id, "fact": self.fact.id}
        values = {"way": "github"} | {name: str(value) for name, value in ids.items()}
        return re.sub(r"{(?:\w+:)?(\w+)}", lambda found: values[found[1]], path)


def make_team(name: str, owner: Person, *recruiters: Person) -> Team:
    with transaction.atomic():
        team = Team.objects.create(name=name, owner=owner, create_key=uuid4())
        for person in (owner, *recruiters):
            Membership.objects.create(team=team, person=person)
    return team


@pytest.fixture
def world(make_person: MakePerson, monkeypatch: pytest.MonkeyPatch) -> World:
    # These tests run inside one transaction, so the connection must stay open.
    monkeypatch.setattr("interviews.api.close_old_connections", lambda: None)
    asha, ravi, mia = (make_person(name) for name in ("asha", "ravi", "mia"))
    blue = make_team("Blue", asha, ravi)
    make_team("Red", mia)
    invite = MemberInvite.objects.create(team=blue, token_hash="h", create_key=uuid4())
    interview = create(asha, uuid4(), "short", ["dsa"])
    opening = Opening.objects.create(team=blue, title="Developer", create_key=uuid4())
    repo = Repo.objects.create(person=asha, name="asha/notes", commit="a" * 40, read_at=now())
    fact = Fact.objects.create(person=asha, source="repo", repo=repo, text="Sorts the notes")
    candidate = Candidate.objects.create(opening=opening, label="One", create_key=uuid4())
    link = Invite.objects.create(
        candidate=candidate, token_hash="i", create_key=uuid4(), ends_at=now() + timedelta(days=7)
    )
    return World(blue, asha, ravi, mia, invite, interview, opening, repo, fact, link)


def call(client: Client, method: str, address: str) -> tuple[int, str]:
    answer = client.generic(method, address, "{}", "application/json")
    code = answer.json().get("code", "") if answer.content and answer.status_code >= 400 else ""
    return answer.status_code, code


NOBODY = (401, "sign_in")
HALF = (403, "finish_first")
HIDDEN = (404, "not_found")
NO_RIGHT = (403, "owner_only")
IN = "in"

# For each word of the table: signed out, newcomer, owner of another team, recruiter, owner.
EXPECTED: dict[str, tuple[object, ...]] = {
    "all": (IN, IN, IN, IN, IN),
    "newcomer": (NOBODY, IN, IN, IN, IN),
    "person": (NOBODY, HALF, IN, IN, IN),
    "member": (NOBODY, HALF, HIDDEN, IN, IN),
    "owner": (NOBODY, HALF, HIDDEN, NO_RIGHT, IN),
    # The address names the owner here, so the recruiter asks to remove somebody else.
    "owner, or the member": (NOBODY, HALF, HIDDEN, NO_RIGHT, IN),
    # A colleague in the team is a stranger here.
    "holder": (NOBODY, HALF, HIDDEN, HIDDEN, IN),
    "holder, but never a candidate": (NOBODY, HALF, HIDDEN, HIDDEN, IN),
    "person who holds it": (NOBODY, HALF, HIDDEN, HIDDEN, IN),
    # An account is no cookie of a candidate.
    "candidate": (NOBODY, NOBODY, NOBODY, NOBODY, NOBODY),
    "job": (NOBODY, NOBODY, NOBODY, NOBODY, NOBODY),
}


@pytest.mark.parametrize(("method", "path", "who"), ROUTES, ids=NAMES)
def test_each_route_lets_in_only_the_right_people(
    world: World, method: str, path: str, who: str
) -> None:
    newcomer = Person.objects.create_user("new@example.com")
    callers = [None, newcomer, world.mia, world.ravi, world.asha]
    for caller, expected in zip(callers, EXPECTED[who], strict=True):
        status, code = call(browser(caller), method, world.address(path, world.asha))
        if expected == IN:
            # Past the rule. The empty body or a later check may still say no.
            assert (status, code) not in {NOBODY, HALF, NO_RIGHT}, caller
            assert status < 500
        else:
            assert (status, code) == expected, caller


def test_a_broken_id_in_the_address_is_a_404(world: World) -> None:
    client = browser(world.asha)
    for broken in ("x", "1", str(world.blue.id).upper(), f"{world.blue.id}x"):
        assert client.get(f"/api/teams/{broken}").status_code == 404


def test_a_foreign_team_and_an_unknown_team_look_the_same(world: World) -> None:
    client = browser(world.mia)
    team_routes = [route for route in ROUTES if ":team}" in route[1]]
    assert len(team_routes) >= 7
    for method, path, who in team_routes:
        foreign = client.generic(method, world.address(path, world.asha), "{}", "application/json")
        nowhere = world.address(path, world.asha).replace(str(world.blue.id), str(uuid4()))
        unknown = client.generic(method, nowhere, "{}", "application/json")
        assert (foreign.status_code, foreign.content) == (404, unknown.content), (path, who)


def test_ids_of_another_team_do_not_work_inside_the_own_team(world: World) -> None:
    red = Team.objects.get(name="Red")
    mia, start = browser(world.mia), f"/api/teams/{red.id}"
    assert call(mia, "DELETE", f"{start}/members/{world.ravi.id}") == HIDDEN
    assert call(mia, "DELETE", f"{start}/member-invites/{world.invite.id}") == HIDDEN
    answer = mia.post(f"{start}/owner", {"person": str(world.ravi.id)}, "application/json")
    assert answer.status_code == 404
    red.refresh_from_db()
    assert red.owner == world.mia
    assert world.blue.memberships.count() == 2
    assert MemberInvite.objects.count() == 1


@pytest.mark.parametrize(("method", "path"), WRITES)
def test_each_write_needs_the_csrf_header(world: World, method: str, path: str) -> None:
    client = browser(world.asha, enforce_csrf_checks=True)
    address = world.address(path, world.ravi)
    assert call(client, method, address) == (403, "csrf")
    token = client.get("/api/sign-in").cookies["csrftoken"].value
    answer = client.generic(
        method, address, "{}", "application/json", headers={"X-CSRFToken": token}
    )
    assert b"csrf" not in answer.content


def test_the_form_to_the_provider_needs_the_csrf_field() -> None:
    client = Client(enforce_csrf_checks=True)
    answer = client.post("/_allauth/browser/v1/auth/provider/redirect", {"provider": "github"})
    assert (answer.status_code, answer["Location"]) == (302, "/sign-in?error=try_again")


def test_another_site_cannot_write_even_with_the_token(world: World) -> None:
    client = browser(world.asha, enforce_csrf_checks=True)
    token = client.get("/api/sign-in").cookies["csrftoken"].value
    headers = {"X-CSRFToken": token, "Origin": "https://evil.example"}
    assert client.delete("/api/me/session", headers=headers).status_code == 403


@pytest.mark.parametrize(("method", "path", "who"), ROUTES, ids=NAMES)
def test_no_answer_may_be_kept(world: World, method: str, path: str, who: str) -> None:
    for caller in (None, world.asha):
        answer = browser(caller).generic(method, world.address(path, world.ravi))
        assert answer["Cache-Control"] == "no-store"


@pytest.mark.parametrize("call_it", ["get", "options", "head"])
def test_reading_changes_nothing(world: World, call_it: str) -> None:
    client = browser(world.asha)
    for _, path, _ in ROUTES:
        getattr(client, call_it)(world.address(path, world.ravi))
    assert Person.objects.count() == 3
    assert Membership.objects.count() == 3
    assert Interview.objects.get().state == "ready"
    assert client.get("/api/me").status_code == 200


def test_every_body_refuses_unknown_fields() -> None:
    bodies = [
        field.annotation
        for _, _, operation in operations_of(api)
        for model in operation.models
        if model.__ninja_param_source__ == "body"
        for field in model.model_fields.values()
    ]
    assert len(bodies) >= 9
    for body in bodies:
        assert isinstance(body, type), body
        assert issubclass(body, Input), body
        assert body.model_config["extra"] == "forbid"
