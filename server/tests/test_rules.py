"""The rules of an interview as tables of cases. No database and no model."""

from dataclasses import replace

import pytest

from content.library import cards
from interviews import rules
from interviews.rules import Ask, Depth, FollowUp, Standing, Step

# The sentences


@pytest.mark.parametrize(
    ("answer", "expected"),
    [
        ("", []),
        ("   ", []),
        ("One.", ["One."]),
        ("One. Two! Three? Four", ["One.", "Two!", "Three?", "Four"]),
        ("  One.\n\nTwo   words.  ", ["One.", "Two words."]),
        ("It costs 3.5 ms. Fine.", ["It costs 3.5 ms.", "Fine."]),
        ("no full stop", ["no full stop"]),
        ("w " * 40, [" ".join("w" * 40)]),
        ("w " * 41, [" ".join("w" * 40), "w"]),
        ("w " * 85 + ". End.", [" ".join("w" * 40)] * 2 + ["w w w w w .", "End."]),
    ],
)
def test_sentences(answer: str, expected: list[str]) -> None:
    assert rules.sentences(answer) == expected


def test_sentences_lose_nothing_and_have_a_limit() -> None:
    for card in cards().values():
        assert " ".join(rules.sentences(card.reference)) == " ".join(card.reference.split())
    assert len(rules.sentences("a. " * 2700)) == 200


# 'I do not know'


@pytest.mark.parametrize(
    "answer",
    [
        "I do not know.",
        "I don't know",
        "i dont know",
        "I don\u2019t know.",
        "Sorry, I don't know this one.",
        "I really don't know.",
        "I don't really know that.",
        "Honestly, I don't know the answer to this.",
        "I do not remember.",
        "I can't remember it right now",
        "I can't answer this question.",
        "No idea",
        "No idea, sorry.",
        "I have no idea about that.",
        "no clue",
        "I'm not sure.",
        "I am not sure about this",
        "Not sure",
        "IDK",
        "idk...",
        "Pass",
        "skip this question please",
        "Next question, please!",
        "I have never heard of it.",
        "Um, no, I don't know. Sorry, I have no idea.",
        "I don't know what it is",
    ],
)
def test_the_usual_forms_of_i_do_not_know(answer: str) -> None:
    assert rules.does_not_know(answer)


@pytest.mark.parametrize(
    "answer",
    [
        "I don't know the name, but both threads wait for each other.",
        "I do not know. Maybe the threads wait for each other?",
        "I am not sure, but I think the array must be sorted.",
        "The server does not know the key.",
        "You do not know which thread runs first.",
        "The threads do not know about each other.",
        "Pass the lock to the next thread.",
        "No.",
        "Yes",
        "Sorry",
        "It never heard of the key.",
        "Skip the sorted half.",
        "42",
        "...",
        "\u0939\u092e \u0928\u0939\u0940\u0902",
        "",
    ],
)
def test_an_answer_with_content_goes_to_the_judge(answer: str) -> None:
    assert not rules.does_not_know(answer)


def test_a_very_long_answer_is_read_fast() -> None:
    assert not rules.does_not_know("i do not know " * 570 + "x")
    assert not rules.does_not_know("no so well " * 720 + "x")


# The depth. 4 points, and number 4 is the why point, when the case says nothing else.


@pytest.mark.parametrize(
    ("shown", "points", "why", "false_claim", "expected"),
    [
        ([], 4, [4], False, "surface"),
        ([], 4, [4], True, "surface"),
        ([1], 4, [4], False, "partial"),
        ([4], 4, [4], False, "partial"),
        ([1, 2], 4, [4], False, "partial"),
        ([1, 2, 3], 4, [4], False, "partial"),  # Three quarters, but no why point.
        ([1, 2, 4], 4, [4], False, "deep"),
        ([1, 2, 3, 4], 4, [4], False, "deep"),
        ([1], 4, [4], True, "surface"),  # A false claim: one step down.
        ([1, 2, 4], 4, [4], True, "partial"),
        ([1, 2, 3, 4], 4, [4], True, "deep"),  # Every point is shown, so it does not count.
        ([1, 3], 3, [3], False, "partial"),  # Two of three are less than three quarters.
        ([1, 2, 3], 3, [3], False, "deep"),
        ([1, 2, 5], 5, [4, 5], False, "partial"),  # Three of five.
        ([1, 2, 3, 5], 5, [4, 5], False, "deep"),
        ([1, 2, 3], 5, [4, 5], True, "surface"),
        ([1, 2], 2, [1, 2], False, "deep"),  # A harder question: each of its points counts as why.
        ([1, 2], 3, [1, 2, 3], False, "partial"),
    ],
)
def test_depth(
    shown: list[int], points: int, why: list[int], false_claim: bool, expected: Depth
) -> None:
    assert rules.depth(shown, points, why, false_claim) == expected


# The missing points


@pytest.mark.parametrize(
    ("why", "shown", "asked", "expected"),
    [
        ([4], [], [], [4, 1, 2, 3]),
        ([3, 4], [], [], [3, 4, 1, 2]),
        ([4], [4], [], [1, 2, 3]),
        ([4], [1], [4], [2, 3]),
        ([4], [1, 2, 3, 4], [], []),
        ([1], [2], [1], [3, 4]),
    ],
)
def test_missing_points(
    why: list[int], shown: list[int], asked: list[int], expected: list[int]
) -> None:
    assert rules.missing_points(4, why, shown, asked) == expected


# What comes next

PARTIAL = Standing(
    depth="partial",
    answered=None,
    follow_ups=0,
    missing=[4, 2],
    easier_used=False,
    seconds_left=1000,
    questions_to_come=2,
)
NO_TIME = {"seconds_left": 0}


@pytest.mark.parametrize(
    ("change", "expected"),
    [
        # The main question was answered.
        ({}, Ask("missing_point", 4)),
        ({"missing": [2]}, Ask("missing_point", 2)),
        ({"missing": []}, "next_question"),
        ({"depth": "deep"}, Ask("harder")),
        ({"depth": "surface"}, Ask("easier")),
        ({"depth": None}, "next_question"),
        # The easier question was already the hint: nobody hears it again.
        ({"depth": "surface", "easier_used": True}, "next_question"),
        ({"depth": "partial", "easier_used": True}, Ask("missing_point", 4)),
        # The first follow-up was for a missing point.
        ({"answered": "missing_point", "follow_ups": 1}, Ask("missing_point", 4)),
        ({"answered": "missing_point", "follow_ups": 1, "depth": "deep"}, Ask("harder")),
        ({"answered": "missing_point", "follow_ups": 1, "depth": "surface"}, Ask("easier")),
        ({"answered": "missing_point", "follow_ups": 1, "depth": None}, "next_question"),
        ({"answered": "missing_point", "follow_ups": 1, "missing": []}, "next_question"),
        # At most two follow-ups of any kind.
        ({"answered": "missing_point", "follow_ups": 2}, "next_question"),
        ({"answered": "missing_point", "follow_ups": 2, "depth": "deep"}, "next_question"),
        ({"answered": "missing_point", "follow_ups": 2, "depth": "surface"}, "next_question"),
        # After the easier and the harder question always the next main question.
        ({"answered": "easier", "follow_ups": 1, "depth": "partial"}, "next_question"),
        ({"answered": "easier", "follow_ups": 1, "depth": "deep"}, "next_question"),
        ({"answered": "easier", "follow_ups": 1, "depth": "surface"}, "next_question"),
        ({"answered": "harder", "follow_ups": 1, "depth": "deep"}, "next_question"),
        ({"answered": "harder", "follow_ups": 1, "depth": "partial"}, "next_question"),
        # A follow-up needs 3 minutes for each question that still comes, plus 2.
        ({"seconds_left": 480}, Ask("missing_point", 4)),
        ({"seconds_left": 479}, "next_question"),
        ({"seconds_left": 479, "depth": "deep"}, "next_question"),
        ({"seconds_left": 479, "depth": "surface"}, "next_question"),
        ({"seconds_left": 300, "questions_to_come": 1}, Ask("missing_point", 4)),
        ({"seconds_left": 299, "questions_to_come": 1}, "next_question"),
        ({"seconds_left": 120, "questions_to_come": 0}, Ask("missing_point", 4)),
        # The end.
        ({"seconds_left": 119, "questions_to_come": 0}, "all_questions"),
        ({"questions_to_come": 0, "depth": None}, "all_questions"),
        ({"questions_to_come": 0, "answered": "harder", "follow_ups": 1}, "all_questions"),
        ({"questions_to_come": 0, "follow_ups": 2, "answered": "missing_point"}, "all_questions"),
        ({"questions_to_come": 0} | NO_TIME, "all_questions"),
        ({"seconds_left": 1}, "next_question"),
        (NO_TIME, "time"),
        ({"seconds_left": -40}, "time"),
        ({"depth": None} | NO_TIME, "time"),
        ({"depth": "deep"} | NO_TIME, "time"),
    ],
)
def test_what_comes_next(change: dict[str, object], expected: Step) -> None:
    assert rules.next_step(replace(PARTIAL, **change)) == expected  # type: ignore[arg-type]


@pytest.mark.parametrize("depth", ["surface", "partial", "deep", None])
@pytest.mark.parametrize("answered", [None, "harder", "missing_point", "easier"])
@pytest.mark.parametrize("follow_ups", [0, 1, 2])
def test_an_interview_always_ends(
    depth: Depth | None, answered: FollowUp | None, follow_ups: int
) -> None:
    """Without time there is never one more question, for every standing."""
    now = replace(PARTIAL, depth=depth, answered=answered, follow_ups=follow_ups, seconds_left=0)
    assert rules.next_step(now) == "time"
    assert rules.next_step(replace(now, questions_to_come=0)) == "all_questions"


# The bridge


@pytest.mark.parametrize(
    ("depth", "false_claim", "follow_ups", "expected"),
    [
        ("partial", False, 0, True),
        ("deep", False, 0, True),
        ("surface", False, 0, False),
        (None, False, 0, False),
        ("partial", True, 0, False),  # A neutral repeat of a false claim sounds like a yes.
        ("deep", True, 0, False),
        ("partial", False, 1, False),  # Only before the first follow-up.
        ("deep", False, 1, False),
    ],
)
def test_when_the_interviewer_takes_up_the_words(
    depth: Depth | None, false_claim: bool, follow_ups: int, expected: bool
) -> None:
    assert rules.takes_up_the_words(depth, false_claim, follow_ups) is expected


# The hint


@pytest.mark.parametrize(
    ("missing", "easier_points", "easier", "is_easier"),
    [
        ([1, 2, 3, 4], [1, 3], "Easier?", True),
        ([2, 3], [1, 3], "Easier?", True),
        ([2, 4], [1, 3], "Easier?", False),
        ([], [1, 3], "Easier?", False),
        ([1], [1], "", False),  # The person has seen it.
    ],
)
def test_hint(missing: list[int], easier_points: list[int], easier: str, is_easier: bool) -> None:
    for number in range(1, 20):
        first = rules.hint(number, missing, easier_points, easier)
        assert (first == "Easier?") is is_easier
        assert first
        assert rules.hint(number, missing, easier_points, easier) == first


def test_the_fixed_sentences_never_judge() -> None:
    for text in (*rules.GO_ON, *rules.SMALL_HINTS, *map(rules.go_on, range(9))):
        assert not set(text.lower().replace(".", "").split()) & {"wrong", "correct", "good", "bad"}


# The time


@pytest.mark.parametrize(
    ("seconds", "expected"),
    [(-5, 0), (0, 0), (59.9, 59), (299, 299), (300, 300), (301, 300), (90_000, 300)],
)
def test_one_question_counts_at_most_five_minutes(seconds: float, expected: int) -> None:
    assert rules.counted(seconds) == expected
