"""The fixed rule that makes each score (ADR 0004). Plain functions: no database and no model."""

from collections.abc import Collection, Sequence
from dataclasses import dataclass
from typing import Literal

from interviews.rules import Depth

# Why a question has its number. The page has a sentence for each one.
type Basis = Literal[
    "no_answer",
    "off_topic",
    "on_topic",
    "less_than_half",
    "half",
    "most",
    "all",
    "most_points",
    "all_points",
]
type NoScore = Literal["", "not_asked", "not_answered", "not_judged"]

SCORES: dict[Basis, int] = {
    "no_answer": 0,
    "off_topic": 0,
    "on_topic": 1,
    "less_than_half": 2,
    "half": 3,
    "most": 4,
    "all": 5,
    # A phase of a coding problem has no harder question.
    "most_points": 4,
    "all_points": 5,
}


@dataclass(frozen=True)
class Judged:
    """What is known about one answer."""

    # The points that it shows: of the main question, or of the harder one.
    shown: frozenset[int] = frozenset()
    # Empty: the main question. Else the kind of the follow-up.
    kind: str = ""
    # False after a skip or 'I do not know'.
    answered: bool = True
    # None: an old answer, from before the judge was asked. It counts as 'on the topic'.
    on_topic: bool | None = True
    false_claim: bool = False
    depth: Depth | Literal[""] = ""


@dataclass(frozen=True)
class Scored:
    score: int
    basis: Basis
    # The place in the list of the answer whose false claim stays. It costs one point.
    false_answer: int | None


def score_question(
    answers: Sequence[Judged], points: int, why: Collection[int], has_harder: bool = True
) -> Scored:
    """The score of a main question. `answers` holds its answer and those to its follow-ups."""
    basis = _basis(answers, points, why, has_harder)
    false_answer = _false_claim_that_stays(answers)
    lost = 0 if false_answer is None else 1
    return Scored(max(0, SCORES[basis] - lost), basis, false_answer)


def _basis(answers: Sequence[Judged], points: int, why: Collection[int], has_harder: bool) -> Basis:
    shown = {point for one in answers if one.kind != "harder" for point in one.shown}
    if not shown:
        said = [one for one in answers if one.answered]
        if not said:
            return "no_answer"
        return "off_topic" if all(one.on_topic is False for one in said) else "on_topic"
    if 2 * len(shown) < points:
        return "less_than_half"
    if 4 * len(shown) < 3 * points or not shown & set(why):
        return "half"
    if not has_harder:
        return "all_points" if len(shown) == points else "most_points"
    harder = any(one.kind == "harder" and one.depth in ("partial", "deep") for one in answers)
    return "all" if len(shown) == points and harder else "most"


def _false_claim_that_stays(answers: Sequence[Judged]) -> int | None:
    """A later answer that shows a point and has no false claim corrects it."""
    stays = None
    for place, one in enumerate(answers):
        if one.false_claim:
            stays = place
        elif one.shown:
            stays = None
    return stays


def mean(scores: Sequence[int]) -> int:
    """Rounded to the nearest whole number, and a half goes up. Python's `round(2.5)` is 2."""
    return (2 * sum(scores) + len(scores)) // (2 * len(scores))
