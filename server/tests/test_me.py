from datetime import timedelta
from uuid import uuid4

import pytest
from allauth.account.models import EmailAddress
from allauth.socialaccount.models import SocialAccount
from django.apps import apps
from django.db import connection
from django.db.models import CASCADE, SET_NULL, ForeignKey
from django.test import Client
from django.utils import timezone

from accounts.models import Person, Session
from teams.models import Membership, Team
from tests.conftest import MakePerson, browser

pytestmark = pytest.mark.django_db

JSON = "application/json"


def test_a_newcomer_becomes_a_person_with_a_name_and_18_or_older() -> None:
    client = browser(Person.objects.create_user("new@example.com"))
    assert client.get("/api/sign-in").json()["who"] == "newcomer"

    half = client.patch("/api/me", {"name": "  Asha  "}, JSON).json()
    assert (half["name"], half["is_complete"]) == ("Asha", False)
    full = client.patch("/api/me", {"is_adult": True, "time_zone": "Asia/Calcutta"}, JSON).json()
    assert (full["is_complete"], full["time_zone"]) == (True, "Asia/Calcutta")
    assert client.get("/api/sign-in").json()["who"] == "person"


def test_a_change_of_one_field_leaves_the_others(make_person: MakePerson) -> None:
    person = make_person("asha")
    since = person.adult_confirmed_at
    client = browser(person)
    client.patch("/api/me", {"time_zone": "Europe/Berlin"}, JSON)
    client.patch("/api/me", {"is_adult": True}, JSON)
    person.refresh_from_db()
    assert (person.name, person.time_zone) == ("Asha", "Europe/Berlin")
    assert person.adult_confirmed_at == since


@pytest.mark.parametrize(
    "change",
    [
        {"name": ""},
        {"name": "   "},
        {"name": "\u200d"},
        {"name": "x" * 81},
        {"name": "a\x00b"},
        {"name": "a\nb"},
        {"name": "a\u202eb"},
        {"name": 5},
        {"time_zone": ""},
        {"time_zone": "Mars/Base"},
        {"time_zone": "../../etc/passwd"},
        {"is_adult": False},
        {"is_adult": "yes"},
        {"email": "other@example.com"},
        {"role": "owner"},
        {"name": "Ok", "id": str(uuid4())},
        {"adult_confirmed_at": "2020-01-01T00:00:00Z"},
    ],
)
def test_wrong_input_changes_nothing(make_person: MakePerson, change: dict[str, object]) -> None:
    person = make_person("asha")
    answer = browser(person).patch("/api/me", change, JSON)
    assert answer.status_code == 422
    assert answer.json() == {"code": "input", "fields": [list(change)[-1]]}
    before = Person.objects.filter(id=person.id).values().get()
    assert (before["name"], before["email"]) == ("Asha", "asha@example.com")
    assert before["time_zone"] == ""


@pytest.mark.parametrize("body", ["", "{", "[]", "null", '"x"', '{"name": "\\ud800"}'])
def test_a_broken_body_is_an_answer_and_not_a_crash(make_person: MakePerson, body: str) -> None:
    answer = browser(make_person("asha")).patch("/api/me", body, JSON)
    assert answer.status_code in {400, 422}
    assert answer.json()["code"] in {"bad_request", "input"}


def test_names_in_other_scripts_are_fine(make_person: MakePerson) -> None:
    client = browser(make_person("asha"))
    for name in ("आशा", "ക്‍ഷമ", "王小明", "O'Neil-Smith", "<script>alert(1)</script>"):
        assert client.patch("/api/me", {"name": name}, JSON).json()["name"] == name


def test_sign_out_ends_this_session_only(make_person: MakePerson) -> None:
    person = make_person("asha")
    here, there = browser(person), browser(person)
    assert here.delete("/api/me/session").status_code == 204
    assert here.get("/api/me").status_code == 401
    assert there.get("/api/me").status_code == 200


def test_sign_out_everywhere_ends_all_sessions_of_the_person(make_person: MakePerson) -> None:
    person = make_person("asha")
    here, there, ravi = browser(person), browser(person), browser(make_person("ravi"))
    old_cookie = here.cookies["sessionid"].value
    assert here.delete("/api/me/sessions").status_code == 204
    assert here.get("/api/me").status_code == 401
    assert there.get("/api/me").status_code == 401
    assert ravi.get("/api/me").status_code == 200
    thief = Client()
    thief.cookies["sessionid"] = old_cookie
    assert thief.get("/api/me").status_code == 401


def test_a_session_ends_after_14_days(make_person: MakePerson) -> None:
    client = browser(make_person("asha"))
    left = Session.objects.get().expire_date - timezone.now()
    assert timedelta(days=13, hours=23) < left <= timedelta(days=14)
    Session.objects.update(expire_date=timezone.now() - timedelta(seconds=1))
    assert client.get("/api/me").status_code == 401


def rows_with(text: str) -> list[str]:
    """Each table with a row that has this text in any column."""
    found = []
    with connection.cursor() as cursor:
        for table in connection.introspection.table_names(cursor):
            # The names of the tables come from the database itself.
            sql = f'SELECT count(*) FROM "{table}" AS r WHERE r::text ILIKE %s'  # noqa: S608
            cursor.execute(sql, [f"%{text}%"])
            row = cursor.fetchone()
            if row and row[0]:
                found.append(table)
    return sorted(found)


def test_deleting_the_account_leaves_no_row_of_the_person(make_person: MakePerson) -> None:
    asha, ravi = make_person("asha"), make_person("ravi")
    team = Team.objects.create(name="Blue", owner=ravi, create_key=uuid4())
    for one in (asha, ravi):
        Membership.objects.create(team=team, person=one)
    SocialAccount.objects.create(user=asha, provider="github", uid="1")
    EmailAddress.objects.create(user=asha, email=asha.email, verified=True, primary=True)
    client, other = browser(asha), browser(asha)
    assert {"accounts_person", "accounts_session", "teams_membership"} <= set(
        rows_with(str(asha.id))
    )

    assert client.delete("/api/me", {"word": "delete"}, JSON).status_code == 204

    assert rows_with(str(asha.id)) == []
    assert rows_with(asha.email) == []
    assert client.get("/api/me").status_code == 401
    assert other.get("/api/me").status_code == 401
    assert Person.objects.get() == ravi
    assert Membership.objects.get().person == ravi


def test_a_newcomer_can_delete_the_account_too() -> None:
    client = browser(Person.objects.create_user("new@example.com"))
    assert client.delete("/api/me", {"word": "delete"}, JSON).status_code == 204
    assert Person.objects.count() == 0


@pytest.mark.parametrize("body", [{}, {"word": "Delete"}, {"word": ""}, {"word": None}])
def test_deleting_the_account_needs_the_word(
    make_person: MakePerson, body: dict[str, object]
) -> None:
    client = browser(make_person("asha"))
    assert client.delete("/api/me", body, JSON).status_code == 422
    assert Person.objects.count() == 1


def test_an_owner_hands_over_or_deletes_the_team_first(make_person: MakePerson) -> None:
    asha = make_person("asha")
    team = Team.objects.create(name="Blue", owner=asha, create_key=uuid4())
    Membership.objects.create(team=team, person=asha)
    client = browser(asha)
    refused = client.delete("/api/me", {"word": "delete"}, JSON)
    assert (refused.status_code, refused.json()) == (409, {"code": "owns_a_team"})
    client.delete(f"/api/teams/{team.id}", {"name": "Blue"}, JSON)
    assert client.delete("/api/me", {"word": "delete"}, JSON).status_code == 204


def test_every_table_with_a_person_empties_itself_when_the_person_goes() -> None:
    """A new table of a later slice must decide this too. The row goes with the person, or its link
    gets empty. PROTECT is only for the team owner."""
    protected = {
        f"{field.model.__name__}.{field.name}"
        for model in apps.get_models()
        for field in model._meta.fields
        if isinstance(field, ForeignKey)
        and field.related_model is Person
        and field.remote_field.on_delete not in (CASCADE, SET_NULL)
    }
    assert protected == {"Team.owner"}
