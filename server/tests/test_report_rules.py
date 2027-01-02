"""The score rule of ADR 0004, as tables of cases. No database and no model."""

import random
import re
from itertools import pairwise

import pytest

from interviews.rules import places, sentences
from reports.rules import Judged, Scored, mean, score_question

POINTS, WHY = 4, [4]


def said(*shown: int, **more: object) -> Judged:
    return Judged(shown=frozenset(shown), **more)  # type: ignore[arg-type]


NOTHING_SAID = Judged(answered=False)
HARD = "harder"


@pytest.mark.parametrize(
    ("name", "answers", "score", "basis"),
    [
        ("a skip", [NOTHING_SAID], 0, "no_answer"),
        ("another topic", [said(on_topic=False)], 0, "off_topic"),
        ("on the topic without a point", [said()], 1, "on_topic"),
        ("only a false claim", [said(false_claim=True)], 0, "on_topic"),
        (
            "another topic with a false claim",
            [said(on_topic=False, false_claim=True)],
            0,
            "off_topic",
        ),
        ("one of four", [said(1)], 2, "less_than_half"),
        ("only the why point", [said(4)], 2, "less_than_half"),
        ("half", [said(1, 2)], 3, "half"),
        ("three of four without the why point", [said(1, 2, 3)], 3, "half"),
        ("three of four with the why point", [said(1, 2, 4)], 4, "most"),
        ("all", [said(1, 2, 3, 4)], 4, "most"),
        # Follow-ups
        ("a follow-up adds its point", [said(1, 2), said(4)], 4, "most"),
        ("a skipped follow-up takes nothing away", [said(1, 2), NOTHING_SAID], 3, "half"),
        ("a skip, then the easier question", [NOTHING_SAID, said(1)], 2, "less_than_half"),
        ("another topic, then on the topic", [said(on_topic=False), said()], 1, "on_topic"),
        ("an old turn without the value", [said(on_topic=None)], 1, "on_topic"),
        # The harder question
        ("all, harder partial", [said(1, 2, 3, 4), said(1, kind=HARD, depth="partial")], 5, "all"),
        ("all, harder deep", [said(1, 2, 3, 4), said(1, 2, kind=HARD, depth="deep")], 5, "all"),
        ("all, harder surface", [said(1, 2, 3, 4), said(kind=HARD, depth="surface")], 4, "most"),
        ("all, harder skipped", [said(1, 2, 3, 4), Judged(kind=HARD, answered=False)], 4, "most"),
        ("three, harder deep", [said(1, 2, 4), said(1, 2, kind=HARD, depth="deep")], 4, "most"),
        # The point 3 of a harder question is another point than the point 3 of the main one.
        ("points of a harder one", [said(1, 2, 4), said(3, kind=HARD, depth="partial")], 4, "most"),
        # A false claim
        ("a false claim that stays", [said(1, 2, false_claim=True)], 2, "half"),
        ("all points and a false claim", [said(1, 2, 3, 4, false_claim=True)], 3, "most"),
        ("corrected", [said(1, 2, false_claim=True), said(4)], 4, "most"),
        ("later, but without a point", [said(1, 2, false_claim=True), said()], 2, "half"),
        ("later, but a skip", [said(1, 2, false_claim=True), NOTHING_SAID], 2, "half"),
        (
            "later, but false again",
            [said(1, false_claim=True), said(2, false_claim=True)],
            2,
            "half",
        ),
        ("false only at the end", [said(1, 2), said(4, false_claim=True)], 3, "most"),
        (
            "corrected by the answer to the harder question",
            [said(1, 2, 4, false_claim=True), said(1, kind=HARD, depth="partial")],
            4,
            "most",
        ),
        (
            "false in the harder answer that shows all its points",
            [said(1, 2, 3, 4), said(1, 2, kind=HARD, depth="deep", false_claim=True)],
            4,
            "all",
        ),
        (
            # A false claim lowers the level by one step, so this one is no fifth step.
            "false in the harder answer that shows some",
            [said(1, 2, 3, 4), said(1, 2, kind=HARD, depth="surface", false_claim=True)],
            3,
            "most",
        ),
    ],
)
def test_the_score_of_one_question(
    name: str, answers: list[Judged], score: int, basis: str
) -> None:
    found = score_question(answers, POINTS, WHY)
    assert (found.score, found.basis) == (score, basis), name


def test_it_names_the_answer_with_the_false_claim_that_stays() -> None:
    wrong = said(1, false_claim=True)
    assert score_question([said(1), wrong, said()], POINTS, WHY).false_answer == 1
    assert score_question([wrong, said(2)], POINTS, WHY).false_answer is None


def test_a_hint_changes_nothing() -> None:
    """A hint is no input of the rule. The report names it."""
    assert "hint" not in Judged.__dataclass_fields__


@pytest.mark.parametrize(
    ("scores", "expected"),
    [([4], 4), ([4, 3], 4), ([2, 3], 3), ([0, 1], 1), ([2, 2, 3], 2), ([5, 4, 4, 5], 5), ([0], 0)],
)
def test_halves_go_up(scores: list[int], expected: int) -> None:
    assert mean(scores) == expected


def test_the_same_points_give_the_same_score_in_100_of_100_runs() -> None:
    answers = [said(1, 2, false_claim=True), said(4), said(1, kind=HARD, depth="partial")]
    assert {score_question(answers, POINTS, WHY) for _ in range(100)} == {Scored(4, "most", None)}


ANSWERS = [
    "One. Two!  Three?\n\nFour",
    "  spaces  inside   a sentence.\tAnd a tab. ",
    "word " * 95,
    "Ein Satz mit \u00e4 \U0001f600 . Noch einer.",
    "",
]


def cut_before(answer: str) -> list[str]:
    """How the judge got the sentences in the test with 120 answers (ADR 0003)."""
    found: list[str] = []
    for part in re.split(r"(?<=[.!?])\s+", answer.strip()):
        words = part.split()
        found += [" ".join(words[i : i + 40]) for i in range(0, len(words), 40)]
    return found[:200]


def test_the_places_cut_the_answer_exactly_as_the_judge_saw_it() -> None:
    makes = random.Random(8)  # noqa: S311
    made = ["".join(makes.choices("ab .!?\n\t\u00e9", k=300)) for _ in range(300)]
    for answer in ANSWERS + made:
        cut = places(answer)
        assert [" ".join(answer[a:b].split()) for a, b in cut] == cut_before(answer)
        assert sentences(answer) == cut_before(answer)
        assert all(a < b for a, b in cut)
        assert all(one[1] <= two[0] for one, two in pairwise(cut))


def test_the_sentences_did_not_change() -> None:
    assert sentences(ANSWERS[0]) == ["One.", "Two!", "Three?", "Four"]
    assert [len(one.split()) for one in sentences(ANSWERS[2])] == [40, 40, 15]
    assert len(sentences("Yes. " * 300)) == 200
