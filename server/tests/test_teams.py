from datetime import timedelta
from typing import Any
from uuid import UUID, uuid4

import pytest
from django.db import IntegrityError, connection, transaction
from django.test import Client
from django.utils import timezone

from accounts.models import Person
from teams.models import MemberInvite, Membership, Team
from tests.conftest import MakePerson, browser

pytestmark = pytest.mark.django_db

JSON = "application/json"


def new_team(client: Client, name: str = "Blue") -> str:
    answer = client.post("/api/teams", {"key": str(uuid4()), "name": name}, JSON)
    assert answer.status_code == 200, answer.content
    return str(answer.json()["id"])


def new_token(client: Client, team: str) -> str:
    answer = client.post(f"/api/teams/{team}/member-invites", {"key": str(uuid4())}, JSON)
    assert answer.status_code == 200, answer.content
    return str(answer.json()["token"])


def accept(client: Client, token: str) -> tuple[int, Any]:
    answer = client.post("/api/member-invites/accept", {"token": token}, JSON)
    return answer.status_code, answer.json()


def open_it(client: Client, token: str) -> tuple[int, Any]:
    answer = client.post("/api/member-invites/open", {"token": token}, JSON)
    return answer.status_code, answer.json()


def members_of(client: Client, team: str) -> dict[str, str]:
    everybody = client.get(f"/api/teams/{team}").json()["members"]
    return {one["name"]: one["role"] for one in everybody}


@pytest.fixture
def asha(make_person: MakePerson) -> Client:
    return browser(make_person("asha"))


@pytest.fixture
def ravi(make_person: MakePerson) -> Client:
    return browser(make_person("ravi"))


def test_who_makes_a_team_owns_it(asha: Client, ravi: Client) -> None:
    team = new_team(asha, "  Blue  ")
    assert asha.get("/api/teams").json() == [{"id": team, "name": "Blue", "role": "owner"}]
    assert ravi.get("/api/teams").json() == []
    shown = asha.get(f"/api/teams/{team}").json()
    assert shown["role"] == "owner"
    assert shown["members"][0]["is_me"] is True
    assert shown["member_invites"] == []


def test_the_same_create_call_twice_makes_one_team(asha: Client, ravi: Client) -> None:
    body = {"key": str(uuid4()), "name": "Blue"}
    first = asha.post("/api/teams", body, JSON).json()
    assert asha.post("/api/teams", body, JSON).json() == first
    assert Team.objects.count() == 1
    # Somebody else with the same key learns nothing about the team.
    with transaction.atomic():
        assert ravi.post("/api/teams", body, JSON).json() == {"code": "try_again"}


@pytest.mark.parametrize(
    "extra",
    [{"role": "owner"}, {"owner": str(uuid4())}, {"id": str(uuid4())}, {"members": []}],
)
def test_extra_fields_change_nothing(asha: Client, ravi: Client, extra: dict[str, object]) -> None:
    body = {"key": str(uuid4()), "name": "Blue", **extra}
    assert asha.post("/api/teams", body, JSON).status_code == 422
    assert Team.objects.count() == 0
    team = new_team(asha)
    token = new_token(asha, team)
    for address, good in [
        (f"/api/teams/{team}", {"name": "Red"}),
        (f"/api/teams/{team}/member-invites", {"key": str(uuid4())}),
    ]:
        method = asha.patch if "invites" not in address else asha.post
        assert method(address, {**good, **extra}, JSON).status_code == 422
    answer = ravi.post("/api/member-invites/accept", {"token": token, **extra}, JSON)
    assert answer.status_code == 422
    assert members_of(asha, team) == {"Asha": "owner"}
    assert MemberInvite.objects.count() == 1


@pytest.mark.parametrize("name", ["", "  ", "x" * 81, "a\x00", "a\nb", None, 7])
def test_a_team_needs_a_real_name(asha: Client, name: object) -> None:
    answer = asha.post("/api/teams", {"key": str(uuid4()), "name": name}, JSON)
    assert answer.status_code == 422
    assert Team.objects.count() == 0


def test_the_owner_changes_the_name_and_the_contact_line(asha: Client) -> None:
    team = new_team(asha)
    changed = asha.patch(f"/api/teams/{team}", {"contact_line": "Ask Asha"}, JSON).json()
    assert (changed["name"], changed["contact_line"]) == ("Blue", "Ask Asha")
    changed = asha.patch(f"/api/teams/{team}", {"name": "Red", "contact_line": ""}, JSON).json()
    assert (changed["name"], changed["contact_line"]) == ("Red", "")


def test_a_member_invite_works_once(asha: Client, ravi: Client, make_person: MakePerson) -> None:
    team = new_team(asha)
    token = new_token(asha, team)
    assert open_it(ravi, token) == (
        200,
        {"team": team, "team_name": "Blue", "owner_name": "Asha", "is_member": False},
    )
    assert members_of(asha, team) == {"Asha": "owner"}  # To look is not to join.

    assert accept(ravi, token) == (200, {"id": team, "name": "Blue", "role": "recruiter"})
    assert members_of(ravi, team) == {"Asha": "owner", "Ravi": "recruiter"}

    mia = browser(make_person("mia"))
    assert open_it(mia, token) == (409, {"code": "invite_used"})
    assert accept(mia, token) == (409, {"code": "invite_used"})
    assert mia.get("/api/teams").json() == []
    # A double click of the person who joined is no error.
    assert accept(ravi, token)[0] == 200
    assert Membership.objects.count() == 2


def test_who_left_cannot_come_back_with_the_used_link(asha: Client, ravi: Client) -> None:
    team = new_team(asha)
    token = new_token(asha, team)
    accept(ravi, token)
    me = Person.objects.get(name="Ravi").id
    assert ravi.delete(f"/api/teams/{team}/members/{me}").status_code == 204
    assert accept(ravi, token) == (409, {"code": "invite_used"})


def test_a_member_who_opens_an_invite_does_not_use_it_up(asha: Client, ravi: Client) -> None:
    team = new_team(asha)
    token = new_token(asha, team)
    assert open_it(asha, token)[1]["is_member"] is True
    assert accept(asha, token) == (200, {"id": team, "name": "Blue", "role": "owner"})
    assert accept(ravi, token)[0] == 200


def test_an_invite_ends_after_7_days(asha: Client, ravi: Client) -> None:
    token = new_token(asha, new_team(asha))
    left = MemberInvite.objects.get().ends_at - timezone.now()
    assert timedelta(days=6, hours=23) < left <= timedelta(days=7)
    MemberInvite.objects.update(ends_at=timezone.now() - timedelta(seconds=1))
    assert open_it(ravi, token) == (410, {"code": "invite_ended"})
    assert accept(ravi, token) == (410, {"code": "invite_ended"})


@pytest.mark.parametrize("token", ["", "guess", "' OR 1=1--", "x" * 200, "\u00e9"])
def test_a_guessed_token_opens_nothing(asha: Client, ravi: Client, token: str) -> None:
    new_token(asha, new_team(asha))
    assert open_it(ravi, token) == (404, {"code": "invite_unknown"})
    assert accept(ravi, token) == (404, {"code": "invite_unknown"})


def test_the_database_holds_only_the_hash_of_the_token(asha: Client, ravi: Client) -> None:
    token = new_token(asha, new_team(asha))
    assert len(token) == 43  # 256 random bits in base64.
    saved = MemberInvite.objects.values().get()
    assert token not in str(saved)
    assert open_it(ravi, str(saved["token_hash"]))[0] == 404


def test_the_same_invite_call_twice_makes_one_invite(asha: Client, ravi: Client) -> None:
    team, body = new_team(asha), {"key": str(uuid4())}
    address = f"/api/teams/{team}/member-invites"
    first, second = (asha.post(address, body, JSON).json() for _ in range(2))
    assert first["id"] == second["id"]
    assert open_it(ravi, first["token"])[0] == 404
    assert accept(ravi, second["token"])[0] == 200
    again = asha.post(address, body, JSON)
    assert (again.status_code, again.json()) == (409, {"code": "invite_used"})


def test_the_key_of_an_invite_of_another_team_changes_nothing(asha: Client, ravi: Client) -> None:
    body = {"key": str(uuid4())}
    blue, red = new_team(asha), new_team(ravi, "Red")
    token = asha.post(f"/api/teams/{blue}/member-invites", body, JSON).json()["token"]
    with transaction.atomic():
        answer = ravi.post(f"/api/teams/{red}/member-invites", body, JSON)
    assert (answer.status_code, answer.json()) == (409, {"code": "try_again"})
    assert open_it(ravi, token)[0] == 200


def test_a_deleted_invite_stops(asha: Client, ravi: Client) -> None:
    team = new_team(asha)
    token = new_token(asha, team)
    shown = asha.get(f"/api/teams/{team}").json()["member_invites"]
    address = f"/api/teams/{team}/member-invites/{shown[0]['id']}"
    assert asha.delete(address).status_code == 204
    assert asha.delete(address).status_code == 404
    assert accept(ravi, token) == (404, {"code": "invite_unknown"})


def test_a_used_invite_cannot_be_deleted(asha: Client, ravi: Client) -> None:
    team = new_team(asha)
    accept(ravi, new_token(asha, team))
    address = f"/api/teams/{team}/member-invites/{MemberInvite.objects.get().id}"
    assert asha.delete(address).status_code == 404
    assert MemberInvite.objects.count() == 1


def test_only_the_owner_sees_open_invites(asha: Client, ravi: Client) -> None:
    team = new_team(asha)
    accept(ravi, new_token(asha, team))
    new_token(asha, team)
    # The used one is not in the list.
    assert len(asha.get(f"/api/teams/{team}").json()["member_invites"]) == 1
    assert ravi.get(f"/api/teams/{team}").json()["member_invites"] == []
    MemberInvite.objects.update(ends_at=timezone.now())
    assert asha.get(f"/api/teams/{team}").json()["member_invites"] == []


def id_of(name: str) -> UUID:
    return Person.objects.get(name=name).id


def test_the_owner_removes_a_recruiter_and_the_recruiter_sees_nothing(
    asha: Client, ravi: Client
) -> None:
    team = new_team(asha)
    accept(ravi, new_token(asha, team))
    assert asha.delete(f"/api/teams/{team}/members/{id_of('Ravi')}").status_code == 204
    assert ravi.get(f"/api/teams/{team}").status_code == 404
    assert ravi.get("/api/teams").json() == []
    assert asha.delete(f"/api/teams/{team}/members/{id_of('Ravi')}").status_code == 404


def test_the_owner_cannot_leave(asha: Client) -> None:
    team = new_team(asha)
    answer = asha.delete(f"/api/teams/{team}/members/{id_of('Asha')}")
    assert (answer.status_code, answer.json()) == (409, {"code": "owner_stays"})


def test_a_hand_over_changes_the_rights_of_both(asha: Client, ravi: Client) -> None:
    team = new_team(asha)
    accept(ravi, new_token(asha, team))
    answer = asha.post(f"/api/teams/{team}/owner", {"person": str(id_of("Ravi"))}, JSON)
    assert answer.json()["role"] == "recruiter"
    assert members_of(ravi, team) == {"Asha": "recruiter", "Ravi": "owner"}
    assert asha.patch(f"/api/teams/{team}", {"name": "Red"}, JSON).status_code == 403
    assert ravi.patch(f"/api/teams/{team}", {"name": "Red"}, JSON).status_code == 200
    assert asha.delete(f"/api/teams/{team}/members/{id_of('Asha')}").status_code == 204


def test_a_hand_over_needs_a_member(asha: Client, ravi: Client) -> None:
    team = new_team(asha)
    answer = asha.post(f"/api/teams/{team}/owner", {"person": str(id_of("Ravi"))}, JSON)
    assert answer.status_code == 404
    assert members_of(asha, team) == {"Asha": "owner"}


def test_deleting_a_team_needs_its_name_and_takes_all_rows(asha: Client, ravi: Client) -> None:
    team = new_team(asha)
    accept(ravi, new_token(asha, team))
    new_token(asha, team)
    wrong = asha.delete(f"/api/teams/{team}", {"name": "blue"}, JSON)
    assert (wrong.status_code, wrong.json()) == (422, {"code": "wrong_name"})
    assert asha.delete(f"/api/teams/{team}", {"name": " Blue "}, JSON).status_code == 204
    counts = [model.objects.count() for model in (Team, Membership, MemberInvite)]
    assert counts == [0, 0, 0]
    assert Person.objects.count() == 2


def test_the_database_refuses_an_owner_who_is_no_member(make_person: MakePerson) -> None:
    asha, ravi = make_person("asha"), make_person("ravi")
    with pytest.raises(IntegrityError), transaction.atomic():
        Team.objects.create(name="Blue", create_key=uuid4())
    with pytest.raises(IntegrityError), transaction.atomic():
        Team.objects.create(name="Blue", owner=asha, create_key=uuid4())
        check_now()
    team = Team.objects.create(name="Blue", owner=asha, create_key=uuid4())
    Membership.objects.create(team=team, person=asha)
    check_now()
    with pytest.raises(IntegrityError), transaction.atomic():
        Team.objects.update(owner=ravi)
        check_now()
    with pytest.raises(IntegrityError), transaction.atomic():
        Membership.objects.all().delete()
        check_now()


def check_now() -> None:
    """The rule waits for the end of a transaction. The test does not end, so it asks now."""
    with connection.cursor() as cursor:
        cursor.execute("SET CONSTRAINTS ALL IMMEDIATE")
        cursor.execute("SET CONSTRAINTS ALL DEFERRED")
