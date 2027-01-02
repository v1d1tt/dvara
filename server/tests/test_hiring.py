"""Openings of a team: rights, saving at the same moment, the lock, and what 'ready' means."""

import json
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from functools import partial
from threading import Barrier, Event
from typing import Any
from uuid import uuid4

import pytest
from django.db import IntegrityError, connection, transaction
from django.test import Client
from django.utils import timezone

from accounts.models import Person
from config.api import api
from content.library import cards
from hiring import checks, scores
from hiring.guide import Guide, Question
from hiring.models import MOST_OPENINGS, Opening
from hiring.private_life import about
from interviews import rules
from teams.models import Membership, Team
from tests.conftest import MakePerson, browser
from tests.test_rights import make_team
from tests.test_routes import operations_of

pytestmark = pytest.mark.django_db(transaction=True)

JSON = "application/json"


def point(text: str, why: bool = False) -> dict[str, Any]:
    return {"text": text, "ask": f"What about {text}?", "why": why}


def question(text: str = "How does an index work?", minutes: int = 5) -> dict[str, Any]:
    return {
        "type": "concepts",
        "topic": "",
        "text": text,
        "reference": "A sorted copy of a column.",
        "points": [point("sorted"), point("fast", True), point("cost", True)],
        "harder": None,
        "easier": None,
        "minutes": minutes,
    }


def guide(*questions: dict[str, Any], skill: str = "Databases") -> dict[str, Any]:
    return {"skills": [{"name": skill, "questions": list(questions or [question()])}]}


class World:
    """`asha` owns Blue and `ravi` is a recruiter there. `mia` owns Red."""

    def __init__(self, make: MakePerson) -> None:
        self.asha, self.ravi, self.mia = (make(name) for name in ("asha", "ravi", "mia"))
        self.team = make_team("Blue", self.asha, self.ravi)
        make_team("Red", self.mia)
        self.owner, self.recruiter, self.stranger = (
            browser(one) for one in (self.asha, self.ravi, self.mia)
        )

    def new(self, client: Client | None = None, **more: Any) -> dict[str, Any]:
        body = {"key": str(uuid4()), "title": "Developer"} | more
        client = client or self.owner
        answer = client.post(f"/api/teams/{self.team.id}/openings", body, JSON)
        assert answer.status_code == 200, answer.content
        return dict(answer.json())


@pytest.fixture
def world(make_person: MakePerson) -> World:
    return World(make_person)


def address(opening: dict[str, Any], rest: str = "") -> str:
    return f"/api/openings/{opening['id']}{rest}"


def save(client: Client, opening: dict[str, Any], content: dict[str, Any], version: int) -> Any:
    body = {"version": version, "guide": content}
    return client.put(address(opening, "/guide"), body, JSON)


def lock(opening: dict[str, Any]) -> None:
    """Slice 14 does this with the first invite."""
    Opening.objects.filter(id=opening["id"]).update(locked_at=timezone.now())


def stored(opening: dict[str, Any]) -> Opening:
    return Opening.objects.get(id=opening["id"])


# Openings


def test_a_new_opening_starts_with_the_contact_line_of_the_team(world: World) -> None:
    Team.objects.filter(id=world.team.id).update(contact_line="hiring@blue.example")
    made = world.new(description="We build things.", next_steps="We write.", camera=True)
    assert made["contact_line"] == "hiring@blue.example"
    assert (made["state"], made["locked"], made["candidates"]) == ("open", False, 0)
    assert made["guide"] == {"skills": []}
    assert made["missing"] == [{"code": "no_skill", "skill": None, "question": None}]
    assert world.new(contact_line="")["contact_line"] == ""


def test_the_same_key_makes_one_opening(world: World) -> None:
    key = str(uuid4())
    assert world.new(key=key)["id"] == world.new(world.recruiter, key=key)["id"]
    assert Opening.objects.count() == 1


def test_the_list_shows_state_and_filters(world: World) -> None:
    first, second = world.new(title="One"), world.new(title="Two")
    world.recruiter.patch(address(first), {"version": 1, "state": "closed"}, JSON)
    start = f"/api/teams/{world.team.id}/openings"
    everything = world.recruiter.get(start).json()
    assert [one["title"] for one in everything["openings"]] == ["Two", "One"]
    assert everything["team_name"] == "Blue"
    closed = world.recruiter.get(f"{start}?state=closed").json()["openings"]
    assert [(one["id"], one["candidates"]) for one in closed] == [(first["id"], 0)]
    assert second["id"] not in str(closed)


@pytest.mark.parametrize(
    "change",
    [
        {"title": ""},
        {"title": "x" * 121},
        {"title": "a\nb"},
        {"description": "x" * 10_001},
        {"next_steps": "x" * 1001},
        {"contact_line": "x" * 201},
        {"locked_at": "2027-01-01T00:00:00Z"},
        {"guide": {"skills": []}},
        {"team": "x"},
    ],
)
def test_wrong_input_for_an_opening_changes_nothing(world: World, change: dict[str, Any]) -> None:
    body = {"key": str(uuid4()), "title": "Developer"} | change
    answer = world.owner.post(f"/api/teams/{world.team.id}/openings", body, JSON)
    assert answer.status_code == 422
    assert Opening.objects.count() == 0
    made = world.new()
    assert world.owner.patch(address(made), {"version": 1} | change, JSON).status_code == 422
    assert stored(made).version == 1


def test_a_job_description_of_the_largest_size_fits(world: World) -> None:
    assert len(world.new(description="x" * 10_000)["description"]) == 10_000


def test_strange_characters_of_a_pasted_text_go_away(world: World) -> None:
    made = world.new(description="One\u202etwo\x00\r\nthree")
    assert made["description"] == "Onetwo\nthree"


def routes_of_an_opening() -> list[tuple[str, str]]:
    return [
        (method, path)
        for _, path, operation in operations_of(api)
        for method in operation.methods
        if ":opening}" in path
    ]


def test_a_member_of_another_team_gets_404_on_every_route(world: World) -> None:
    made = world.new(description="A job.")
    save(world.owner, made, guide(), 1)
    before = stored(made).__dict__ | {"_state": None}
    assert len(routes_of_an_opening()) >= 7
    for method, path in routes_of_an_opening():
        rest = path.partition("}")[2]
        body = json.dumps({"version": 2, "guide": guide(), "title": "Developer"})
        foreign = world.stranger.generic(method, address(made, rest), body, JSON)
        unknown = world.stranger.generic(method, f"/api/openings/{uuid4()}{rest}", body, JSON)
        assert (foreign.status_code, foreign.content) == (404, unknown.content), (method, path)
    for method, path in (("get", "openings"), ("post", "openings")):
        answer = getattr(world.stranger, method)(f"/api/teams/{world.team.id}/{path}")
        assert answer.status_code == 404
    assert stored(made).__dict__ | {"_state": None} == before
    assert Opening.objects.count() == 1


def test_a_removed_member_can_do_nothing_more(world: World) -> None:
    made = world.new(description="A job.")
    assert world.recruiter.get(address(made)).status_code == 200
    removed = world.owner.delete(f"/api/teams/{world.team.id}/members/{world.ravi.id}")
    assert removed.status_code == 204
    for method, path in routes_of_an_opening():
        body = json.dumps({"version": 1, "guide": guide(), "title": "Developer"})
        answer = world.recruiter.generic(method, address(made, path.partition("}")[2]), body, JSON)
        assert answer.status_code == 404, (method, path)
    assert stored(made).guide == {"skills": []}


def test_only_the_owner_deletes_and_only_with_the_title(world: World) -> None:
    made = world.new()
    refused = world.recruiter.delete(address(made), {"title": "Developer"}, JSON)
    assert (refused.status_code, refused.json()) == (403, {"code": "owner_only"})
    wrong = world.owner.delete(address(made), {"title": "developer"}, JSON)
    assert (wrong.status_code, wrong.json()) == (422, {"code": "wrong_name"})
    assert Opening.objects.count() == 1
    assert world.owner.delete(address(made), {"title": "Developer"}, JSON).status_code == 204
    assert Opening.objects.count() == 0


def test_a_copy_has_all_but_the_lock(world: World) -> None:
    made = world.new(description="A job.", contact_line="c", next_steps="n", camera=True)
    save(world.owner, made, guide(), 1)
    world.owner.patch(address(made), {"version": 1, "state": "closed"}, JSON)
    lock(made)
    body = {"key": str(uuid4())}
    first = world.recruiter.post(address(made, "/copy"), body, JSON).json()
    again = world.recruiter.post(address(made, "/copy"), body, JSON).json()
    assert first == again and Opening.objects.count() == 2
    copy = world.recruiter.get(f"/api/openings/{first['id']}").json()
    assert (copy["title"], copy["locked"], copy["state"]) == ("Developer (copy)", False, "open")
    assert (copy["description"], copy["contact_line"], copy["next_steps"], copy["camera"]) == (
        "A job.",
        "c",
        "n",
        True,
    )
    assert copy["guide"] == guide()
    changed = save(world.recruiter, copy, guide(question("Why is an index not free?")), 1)
    assert changed.status_code == 200
    assert stored(made).guide == guide()


def test_the_title_of_a_copy_stays_inside_its_size(world: World) -> None:
    made = world.new(title="x" * 120)
    copied = world.owner.post(address(made, "/copy"), {"key": str(uuid4())}, JSON)
    assert len(Opening.objects.get(id=copied.json()["id"]).title) == 120


# Two members at once


def test_a_save_of_an_old_version_changes_nothing_and_shows_the_newest(world: World) -> None:
    made = world.new()
    assert save(world.owner, made, guide(question("What is a lock?")), 1).status_code == 200
    answer = save(world.recruiter, made, guide(question("What is a join?")), 1)
    assert answer.status_code == 409
    found = answer.json()
    assert (found["code"], found["opening"]["guide_saved_by"]) == ("newer_guide", "Asha")
    assert found["opening"]["guide_saved_at"]
    assert found["opening"]["guide"] == guide(question("What is a lock?"))
    assert stored(made).guide == guide(question("What is a lock?"))
    # 'Keep mine': the same text again, with the version that the answer showed.
    kept = save(world.recruiter, made, guide(question("What is a join?")), 2)
    assert (kept.status_code, kept.json()["guide_version"]) == (200, 3)
    assert kept.json()["guide_saved_by"] == "Ravi"


def test_the_same_guide_a_second_time_is_not_a_conflict(world: World) -> None:
    made = world.new()
    for _ in range(2):
        answer = save(world.owner, made, guide(), 1)
        assert (answer.status_code, answer.json()["guide_version"]) == (200, 2)


def test_the_details_have_their_own_version(world: World) -> None:
    made = world.new()
    save(world.owner, made, guide(), 1)
    first = world.owner.patch(address(made), {"version": 1, "next_steps": "We write."}, JSON)
    assert (first.status_code, first.json()["version"], first.json()["guide_version"]) == (
        200,
        2,
        2,
    )
    second = world.recruiter.patch(address(made), {"version": 1, "next_steps": "We call."}, JSON)
    assert (second.status_code, second.json()["code"]) == (409, "newer_details")
    assert second.json()["opening"]["saved_by"] == "Asha"
    assert stored(made).next_steps == "We write."
    same = world.recruiter.patch(address(made), {"version": 1, "next_steps": "We write."}, JSON)
    assert (same.status_code, same.json()["version"]) == (200, 2)


def together(*calls: Callable[[], Any]) -> list[Any]:
    barrier = Barrier(len(calls))

    def run(call: Callable[[], Any]) -> Any:
        try:
            barrier.wait(timeout=10)
            return call()
        finally:
            connection.close()

    with ThreadPoolExecutor(len(calls)) as pool:
        return [future.result(timeout=20) for future in [pool.submit(run, one) for one in calls]]


def test_two_saves_at_the_same_moment_keep_one_and_refuse_the_other(world: World) -> None:
    for number in range(12):
        made = world.new(title=f"Job {number}")
        texts = ("What is a lock?", "What is a join?")
        answers = together(
            partial(save, world.owner, made, guide(question(texts[0])), 1),
            partial(save, world.recruiter, made, guide(question(texts[1])), 1),
        )
        statuses = [answer.status_code for answer in answers]
        assert sorted(statuses) == [200, 409], number
        assert stored(made).guide == guide(question(texts[statuses.index(200)]))
        assert stored(made).guide_version == 2


def test_two_changes_of_the_details_at_the_same_moment(world: World) -> None:
    for number in range(12):
        made = world.new(title=f"Job {number}")
        answers = together(
            partial(world.owner.patch, address(made), {"version": 1, "next_steps": "a"}, JSON),
            partial(world.recruiter.patch, address(made), {"version": 1, "next_steps": "b"}, JSON),
        )
        assert sorted(answer.status_code for answer in answers) == [200, 409], number


def test_a_member_removed_while_the_save_waits_saves_nothing(world: World) -> None:
    """The rule let the save in, then the owner removed the member before the write."""
    made = world.new()
    held, go = Event(), Event()

    def remove() -> None:
        with transaction.atomic():
            list(Team.objects.select_for_update().filter(id=world.team.id))
            held.set()
            go.wait(timeout=10)
            Membership.objects.filter(person=world.ravi, team=world.team).delete()
        connection.close()

    def write() -> int:
        status = save(world.recruiter, made, guide(), 1).status_code
        connection.close()
        return int(status)

    with ThreadPoolExecutor(2) as pool:
        removal = pool.submit(remove)
        assert held.wait(timeout=10)
        writing = pool.submit(write)
        with connection.cursor() as cursor:
            for _ in range(500):
                cursor.execute(
                    "SELECT count(*) FROM pg_stat_activity WHERE wait_event_type = 'Lock'"
                )
                if cursor.fetchone()[0]:
                    break
                cursor.execute("SELECT pg_sleep(0.01)")
        go.set()
        removal.result(timeout=10)
        assert writing.result(timeout=10) == 404
    assert stored(made).guide == {"skills": []}


# The lock


def test_after_the_lock_no_route_changes_the_guide(world: World) -> None:
    made = world.new(description="A job.")
    save(world.owner, made, guide(), 1)
    lock(made)
    for version in (1, 2):
        answer = save(world.owner, made, guide(question("What is a join?")), version)
        assert (answer.status_code, answer.json()) == (409, {"code": "locked"})
    assert save(world.owner, made, {"skills": []}, 2).status_code == 409
    drafted = world.owner.post(address(made, "/draft"), {}, JSON)
    assert (drafted.status_code, drafted.json()) == (409, {"code": "locked"})
    body = json.dumps({"version": 1, "guide": {"skills": []}, "key": str(uuid4())})
    for method, path in routes_of_an_opening():
        if method != "DELETE":
            world.owner.generic(method, address(made, path.partition("}")[2]), body, JSON)
    assert (stored(made).guide, stored(made).guide_version) == (guide(), 2)
    # The rest stays free: the team can still close the opening or change its words.
    answer = world.owner.patch(address(made), {"version": 1, "state": "closed"}, JSON)
    assert (answer.status_code, answer.json()["locked"]) == (200, True)


OTHER = json.dumps({"skills": []})
CHANGES = {
    "guide": "UPDATE hiring_opening SET guide = %(other)s WHERE id = %(id)s",
    "every guide": "UPDATE hiring_opening SET guide = %(other)s",
    "version": "UPDATE hiring_opening SET guide_version = 9 WHERE id = %(id)s",
    "lock off": "UPDATE hiring_opening SET locked_at = NULL WHERE id = %(id)s",
    "lock moved": "UPDATE hiring_opening SET locked_at = now() WHERE id = %(id)s",
    "lock off and guide": "UPDATE hiring_opening SET locked_at = NULL, guide = %(other)s",
    "another id": "UPDATE hiring_opening SET id = gen_random_uuid() WHERE id = %(id)s",
    "upsert": (
        "INSERT INTO hiring_opening SELECT * FROM hiring_opening WHERE id = %(id)s "
        "ON CONFLICT (id) DO UPDATE SET guide = %(other)s"
    ),
    "merge": (
        "MERGE INTO hiring_opening o USING (SELECT %(id)s::uuid AS id) w ON o.id = w.id "
        "WHEN MATCHED THEN UPDATE SET guide = %(other)s"
    ),
}


@pytest.mark.parametrize("sql", CHANGES.values(), ids=CHANGES)
def test_the_database_refuses_each_change_of_a_locked_guide(world: World, sql: str) -> None:
    made = world.new()
    save(world.owner, made, guide(), 1)
    lock(made)
    before = stored(made)
    with pytest.raises(IntegrityError, match="locked"):
        with connection.cursor() as cursor:
            cursor.execute(sql, {"id": made["id"], "other": OTHER})
    after = stored(made)
    assert (after.guide, after.guide_version, after.locked_at) == (
        before.guide,
        before.guide_version,
        before.locked_at,
    )


def test_the_database_allows_a_guide_without_a_lock(world: World) -> None:
    made = world.new()
    with connection.cursor() as cursor:
        cursor.execute(CHANGES["guide"], {"id": made["id"], "other": OTHER})
        cursor.execute(CHANGES["lock moved"], {"id": made["id"]})


def test_a_locked_guide_does_not_stop_deleting(world: World, make_person: MakePerson) -> None:
    ravi_saved, second = world.new(world.recruiter), world.new()
    save(world.recruiter, ravi_saved, guide(), 1)
    world.recruiter.patch(address(ravi_saved), {"version": 1, "next_steps": "n"}, JSON)
    save(world.owner, second, guide(), 1)
    lock(ravi_saved)
    lock(second)
    # A person: the opening stays, and the link to the person goes.
    assert world.recruiter.delete("/api/me", {"word": "delete"}, JSON).status_code == 204
    kept = stored(ravi_saved)
    assert (kept.guide_saved_by, kept.saved_by, kept.guide) == (None, None, guide())
    assert world.owner.get(address(ravi_saved)).json()["guide_saved_by"] is None
    # An opening.
    assert world.owner.delete(address(second), {"title": "Developer"}, JSON).status_code == 204
    # A team.
    answer = world.owner.delete(f"/api/teams/{world.team.id}", {"name": "Blue"}, JSON)
    assert answer.status_code == 204
    assert Opening.objects.count() == 0


# Ready, and what is missing


def two_skills(first: int, second: int) -> dict[str, Any]:
    content = guide(*[question(minutes=1) for _ in range(first)])
    content["skills"].append(guide(*[question(minutes=1) for _ in range(second)])["skills"][0])
    return content


def codes(content: dict[str, Any]) -> list[str]:
    return [gap.code for gap in checks.missing(Guide.model_validate(content))]


def changed(**more: Any) -> dict[str, Any]:
    return guide(question() | more)


def test_a_full_question_makes_a_ready_guide() -> None:
    assert codes(guide()) == []
    harder = {"question": "And then?", "reference": "So.", "points": ["a", "b"]}
    easier = {"question": "What is a list?", "points": [1]}
    assert codes(changed(harder=harder, easier=easier)) == []


@pytest.mark.parametrize(
    ("content", "code"),
    [
        ({"skills": []}, "no_skill"),
        ({"skills": [{"name": "", "questions": [question()]}]}, "skill_name"),
        ({"skills": [{"name": "Databases", "questions": []}]}, "skill_question"),
        (changed(text=""), "question_text"),
        (changed(reference="  "), "reference"),
        (changed(points=[point("a", True), point("b")]), "few_points"),
        (changed(points=[point("a"), point("b"), point("c")]), "no_why"),
        (changed(points=[point("a", True), point("b"), {"text": "c", "ask": ""}]), "point_text"),
        (changed(harder={"question": "More?", "reference": "", "points": ["a", "b"]}), "harder"),
        (changed(harder={"question": "More?", "reference": "r", "points": ["a"]}), "harder"),
        (changed(harder={"question": "More?", "reference": "r", "points": ["a", ""]}), "harder"),
        (changed(easier={"question": "Less?", "points": [4]}), "easier"),
        (changed(easier={"question": "Less?", "points": []}), "easier"),
        (two_skills(5, 4), "many_questions"),
        (guide(question(minutes=30), question(minutes=30), question(minutes=1)), "long"),
    ],
)
def test_each_gap_is_named(content: dict[str, Any], code: str) -> None:
    assert codes(content) == [code]


def test_eight_questions_and_60_minutes_are_still_ready() -> None:
    assert codes(guide(*[question(minutes=7) for _ in range(4)] + [question(minutes=8)] * 4)) == []


def test_a_gap_names_its_place(world: World) -> None:
    made = world.new()
    content = guide()
    content["skills"].append({"name": "Web", "questions": [question(), question(text="")]})
    found = save(world.owner, made, content, 1).json()
    assert found["missing"] == [{"code": "question_text", "skill": 1, "question": 1}]


@pytest.mark.parametrize(
    "content",
    [
        guide(question() | {"type": "coding"}),
        guide(question() | {"minutes": 0}),
        guide(question() | {"minutes": 31}),
        guide(question() | {"text": "x" * 601}),
        guide(question() | {"reference": "x" * 3001}),
        guide(question() | {"points": [point("a")] * 6}),
        guide(question() | {"topic": "Not A Topic"}),
        guide(question() | {"score": 5}),
        guide(question() | {"points": [point("a") | {"x": 1}]}),
        guide(question() | {"easier": {"question": "q", "points": [6]}}),
        {"skills": [{"name": "x" * 81, "questions": []}]},
        {"skills": [{"name": "a\nb", "questions": []}]},
        {"skills": [{"name": "a", "questions": []}] * 11},
        {"skills": [{"name": "a", "questions": [question()] * 9}]},
        {"skills": [{"name": "a", "questions": [question()] * 6}] * 3},
        {"skills": [], "locked_at": None},
        # Each field fits, and the whole does not.
        {
            "skills": [
                {
                    "name": "a",
                    "questions": [
                        question()
                        | {
                            "reference": "x" * 3000,
                            "points": [point("y" * 280)] * 5,
                            "harder": {
                                "question": "x" * 600,
                                "reference": "x" * 2000,
                                "points": ["x" * 300] * 3,
                            },
                        }
                    ]
                    * 8,
                }
            ]
            * 2
        },
    ],
)
def test_a_guide_of_a_wrong_form_is_refused(world: World, content: dict[str, Any]) -> None:
    made = world.new()
    assert save(world.owner, made, content, 1).status_code == 422
    assert stored(made).guide == {"skills": []}


# Private life


def test_a_question_about_private_life_gets_a_warning_and_is_still_saved(world: World) -> None:
    made = world.new()
    content = guide(question("Do you have children?"), question())
    content["skills"].append({"name": "Family situation", "questions": []})
    found = save(world.owner, made, content, 1)
    assert found.status_code == 200
    assert found.json()["warnings"] == [
        {"about": "marriage_or_children", "skill": 0, "question": 0},
        {"about": "family", "skill": 1, "question": None},
    ]


@pytest.mark.parametrize("place", ["ask", "point", "reference", "harder", "easier"])
def test_each_text_of_a_question_is_read(place: str) -> None:
    bad = "What is your religion?"
    content = question()
    if place == "ask":
        content["points"][0]["ask"] = bad
    elif place == "point":
        content["points"][0]["text"] = bad
    elif place == "reference":
        content["reference"] = bad
    elif place == "harder":
        content["harder"] = {"question": "q", "reference": "r", "points": ["a", bad]}
    else:
        content["easier"] = {"question": bad, "points": [1]}
    assert len(checks.warnings(Guide.model_validate(guide(content)))) == 1


# Scores


def test_the_score_table_agrees_with_the_rule_for_the_depth() -> None:
    """'4' is where the rule starts to say 'deep', and '3' where half of the points are there."""
    for n in (3, 4, 5):
        why = [1]
        deep = next(
            count
            for count in range(1, n + 1)
            if rules.depth(set(range(1, count + 1)), n, why, False) == "deep"
        )
        rows = scores.table(n)
        assert len(rows) == 6
        assert rows[4].startswith(f"{deep} of {n} points" if deep < n else f"All {n} points")
        assert "why point" in rows[4]
        without_why = rules.depth(set(range(2, n + 1)), n, why, False)
        assert without_why == "partial"


def test_the_words_for_each_number_of_points() -> None:
    assert scores.table(3)[2:5] == [
        "1 of 3 points.",
        "2 of 3 points or more, but not enough for a 4.",
        "All 3 points, with a why point among them.",
    ]
    assert scores.table(4)[2:5] == [
        "1 of 4 points.",
        "2 of 4 points or more, but not enough for a 4.",
        "3 of 4 points or more, with a why point among them.",
    ]
    assert scores.table(5)[2] == "1 to 2 of 5 points."


def test_the_page_gets_the_table_from_the_server(world: World) -> None:
    tables = world.new()["score_tables"]
    assert tables == [{"points": n, "rows": scores.table(n)} for n in (3, 4, 5)]


# Cards


def test_every_card_can_go_into_a_guide_as_it_is(world: World) -> None:
    found = world.recruiter.get(address(world.new(), "/cards")).json()
    assert [card["topic"] for card in found] == list(cards())
    for card in found:
        one = Question.model_validate(card["question"])
        content = Guide.model_validate({"skills": [{"name": "s", "questions": [one]}]})
        assert checks.missing(content) == [], card["topic"]
        assert checks.warnings(content) == [], card["topic"]
        assert about(card["title"]) is None


def test_a_newcomer_and_a_stranger_without_sign_in_see_nothing(world: World) -> None:
    made = world.new()
    nobody = Person.objects.create_user("new@example.com")
    assert browser(nobody).get(address(made)).json() == {"code": "finish_first"}
    assert Client().get(address(made)).status_code == 401


def test_a_team_holds_at_most_100_openings(world: World) -> None:
    made = world.new(title="First")
    team = world.team
    Opening.objects.bulk_create(
        Opening(team=team, title=f"Job {n}", create_key=uuid4()) for n in range(MOST_OPENINGS - 2)
    )
    url = f"/api/teams/{team.id}/openings"
    new = [{"key": str(uuid4()), "title": f"One more {n}"} for n in range(4)]
    # Two at the same moment for the last place.
    answers = together(
        partial(world.owner.post, url, new[0], JSON),
        partial(world.recruiter.post, url, new[1], JSON),
    )
    assert sorted(answer.status_code for answer in answers) == [200, 409]
    assert Opening.objects.filter(team=team).count() == MOST_OPENINGS
    for answer in (
        world.owner.post(url, new[2], JSON),
        world.owner.post(address(made, "/copy"), {"key": new[3]["key"]}, JSON),
    ):
        assert (answer.status_code, answer.json()) == (409, {"code": "too_many_openings"})
    # The same key again gives the opening that it made before.
    first_key = str(Opening.objects.get(id=made["id"]).create_key)
    again = world.owner.post(url, {"key": first_key, "title": "First"}, JSON)
    assert (again.status_code, again.json()["id"]) == (200, made["id"])
    assert Opening.objects.filter(team=team).count() == MOST_OPENINGS
