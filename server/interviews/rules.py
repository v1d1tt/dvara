"""The fixed rules of an interview. Plain functions: no database, no model, no clock.

No model decides how deep an answer is or what comes next (ADR 0003). Points have the numbers
1, 2, 3 and so on, in the order of the card.
"""

import re
from collections.abc import Collection, Sequence
from dataclasses import dataclass
from typing import Literal

type Depth = Literal["surface", "partial", "deep"]
type FollowUp = Literal["harder", "missing_point", "easier"]
# "stopped": a member of the team ended the link of a candidate.
type EndReason = Literal["all_questions", "time", "person", "end_date", "stopped"]
type Type = Literal["concepts", "cv", "behavioural", "coding"]
# The questions of these types are about the person's own work, and only the person knows it.
OWN_WORK: frozenset[str] = frozenset({"cv", "behavioural"})
type Length = Literal["short", "full", "one"]

MAX_FOLLOW_UPS = 2
# One question counts at most this long. So a break does not use the interview up.
MAX_SECONDS_FOR_A_TURN = 5 * 60
# Somebody who writes code needs longer, in each phase: they can write at any time.
MAX_SECONDS_FOR_A_CODING_TURN = 20 * 60
# A follow-up is asked only when this much is left: for each main question that still comes ...
SECONDS_FOR_A_QUESTION = 3 * 60
# ... and for the follow-up itself.
SECONDS_FOR_A_FOLLOW_UP = 2 * 60


@dataclass(frozen=True)
class Plan:
    questions: int
    minutes: int


# 'one' is for a single question: the trial of a visitor.
PLANS: dict[Type, dict[Length, Plan]] = {
    "concepts": {"short": Plan(3, 12), "full": Plan(5, 25), "one": Plan(1, 6)},
    "cv": {"short": Plan(2, 12), "full": Plan(4, 25)},
    "behavioural": {"short": Plan(2, 10), "full": Plan(4, 20)},
    # One problem. Its five phases are the questions.
    "coding": {"short": Plan(5, 20), "full": Plan(5, 40)},
}


# The answer

# An answer has at most 8,000 characters. This many sentences are more than anybody types in them.
MAX_SENTENCES = 200


def places(answer: str) -> list[tuple[int, int]]:
    """Where each numbered sentence of an answer begins and ends. So a quote is a copy of the
    answer, letter by letter. A sentence without a full stop is cut after 40 words."""
    found: list[tuple[int, int]] = []
    start = 0
    for end in [*(gap.start() for gap in re.finditer(r"(?<=[.!?])\s+", answer)), len(answer)]:
        words = [word.span() for word in re.finditer(r"\S+", answer[start:end])]
        for i in range(0, len(words), 40):
            part = words[i : i + 40]
            found.append((start + part[0][0], start + part[-1][1]))
        start = end
    return found[:MAX_SENTENCES]


def sentences(answer: str) -> list[str]:
    """The numbered sentences of an answer, as the judge gets them."""
    return [" ".join(answer[start:end].split()) for start, end in places(answer)]


_BEFORE = r"(?:sorry|um+|uh+|hm+|well|ok|okay|honestly|actually|no|to be honest|but|and|so)"
_SURELY = r"(?:really|honestly|just|actually|also|still|simply)"
_NOT = r"(?:do not|don't|dont|did not|didn't|cannot|can not|can't|cant)"
_THAT = (
    r"(?:this|that|it|the answer|an answer|the answer to (?:this|that)|this one|that one"
    r"|(?:this|that|the) question|anything|about (?:this|that|it)|what (?:this|that|it) is)"
)
_AFTER = r"(?:sorry|yet|at all|right now|now|anymore|any more|either|to be honest|honestly|please)"
_CORE = "|".join(
    (
        rf"(?:i )?(?:{_SURELY} )*{_NOT} (?:{_SURELY} )*"
        rf"(?:know|remember|recall|answer|say|have (?:an|any) (?:idea|answer))(?: {_THAT})*",
        rf"(?:i )?(?:{_SURELY} )*(?:have )?(?:absolutely )?no (?:idea|clue)(?: {_THAT})*",
        rf"(?:i am |i'm |im )?(?:{_SURELY} )*not (?:so |too |very |really )?sure(?: {_THAT})*",
        rf"(?:i have |i've |i )?never (?:heard|learned|learnt|studied)(?: of)?(?: {_THAT})*",
        r"idk|dunno|i dunno|pass|i pass|skip|skip (?:this|it|this one|this question)",
        r"next|next question|next one",
    )
)
_DOES_NOT_KNOW = re.compile(rf"(?:{_BEFORE} )*(?:(?:{_CORE})(?: {_AFTER})*(?: |$))+")


def does_not_know(answer: str) -> bool:
    """True when the whole answer only says 'I do not know', in one of its usual forms.

    One more word about the topic makes it a normal answer, and the judge reads it.
    """
    text = answer.lower().replace("\u2019", "'")
    return bool(_DOES_NOT_KNOW.fullmatch(" ".join(re.sub(r"[^a-z' ]+", " ", text).split())))


# The depth


def depth(shown: Collection[int], points: int, why: Collection[int], false_claim: bool) -> Depth:
    """Deep: three quarters of the points or more, and one of them is a why point.
    Partial: at least one point. Surface: none.
    A false claim lowers the level by one step, but not when every point is shown."""
    levels: tuple[Depth, ...] = ("surface", "partial", "deep")
    level = 2 if 4 * len(shown) >= 3 * points and set(shown) & set(why) else 1 if shown else 0
    if false_claim and len(shown) < points:
        level = max(0, level - 1)
    return levels[level]


# What comes next


@dataclass(frozen=True)
class Standing:
    """What is known after an answer. The points of a main question and its follow-ups count
    together."""

    # None: the person skipped the question or does not know the answer.
    depth: Depth | None
    # The kind of the question that was answered. None: the main question.
    answered: FollowUp | None
    # How many follow-ups this main question had.
    follow_ups: int
    # The points that are not shown and that no follow-up asked for. Why points come first.
    missing: Sequence[int]
    # The easier question was asked, or it was the hint, or there is none.
    easier_used: bool
    seconds_left: int
    # Main questions that still come.
    questions_to_come: int
    # A question of a team can have none, and a phase of a coding problem never has one.
    has_harder: bool = True
    # A phase has no easier question either. Its first points are the easy ones.
    is_phase: bool = False
    # A test result that is still missing, and nobody asked about it. Only for a phase.
    missing_fact: int | None = None


@dataclass(frozen=True)
class Ask:
    follow_up: FollowUp
    point: int | None = None


type Step = Ask | Literal["next_question"] | EndReason


def missing_points(
    points: int, why: Collection[int], shown: Collection[int], asked: Collection[int]
) -> list[int]:
    """Why points first, then from top to bottom."""
    left = [n for n in range(1, points + 1) if n not in shown and n not in asked]
    return sorted(left, key=lambda number: number not in why)


def follow_up(now: Standing) -> Ask | None:
    if now.depth is None or now.answered in ("harder", "easier"):
        return None
    if now.follow_ups >= MAX_FOLLOW_UPS:
        return None
    needed = now.questions_to_come * SECONDS_FOR_A_QUESTION + SECONDS_FOR_A_FOLLOW_UP
    if now.seconds_left < needed:
        return None
    if now.missing_fact:  # Also after a deep answer: the person can still correct the code.
        return Ask("missing_point", now.missing_fact)
    if now.depth == "deep":
        return Ask("harder") if now.has_harder else None
    if now.depth == "partial":
        return Ask("missing_point", now.missing[0]) if now.missing else None
    if now.is_phase:
        return Ask("missing_point", min(now.missing)) if now.missing else None
    return None if now.easier_used else Ask("easier")


def next_step(now: Standing) -> Step:
    if ask := follow_up(now):
        return ask
    if not now.questions_to_come:
        return "all_questions"
    return "next_question" if now.seconds_left > 0 else "time"


def takes_up_the_words(depth: Depth | None, false_claim: bool, follow_ups: int) -> bool:
    """If a bridge from the model stands before the follow-up that comes now.

    Never after a false claim: a neutral repeat of it sounds like a yes. And only before the first
    follow-up of a main question: all bridges begin in the same way.
    """
    return depth in ("partial", "deep") and not false_claim and follow_ups == 0


# What the interviewer says without a model

GO_ON = (
    "No problem. Let us go on.",
    "That is fine. Here is the next one.",
    "All right. We go on with something else.",
)
SMALL_HINTS = (
    "Think of a small example, and say what happens first and what happens next.",
    "Start with the part that you know, and say it in your own words.",
    "Imagine that you explain it to a friend. What would you say first?",
)


def go_on(number: int) -> str:
    return GO_ON[number % len(GO_ON)]


def hint(number: int, missing: Collection[int], easier_points: Collection[int], easier: str) -> str:
    """The easier question, when it leads to a point that is missing. Else a small sentence that
    gives no point away. `easier` is empty when the person has seen this question."""
    if easier and set(missing) & set(easier_points):
        return easier
    return SMALL_HINTS[number % len(SMALL_HINTS)]


# The time


def longer(seconds: int, extra_time: int) -> int:
    """A limit with the extra time of a candidate, in percent."""
    return seconds * (100 + extra_time) // 100


def most_seconds(type: str, extra_time: int = 0) -> int:
    """One answer uses no more of the time."""
    most = MAX_SECONDS_FOR_A_CODING_TURN if type == "coding" else MAX_SECONDS_FOR_A_TURN
    return longer(most, extra_time)


def counted(seconds: float, extra_time: int = 0, type: str = "concepts") -> int:
    """How much of the time since the question counts."""
    return int(min(max(seconds, 0), most_seconds(type, extra_time)))
