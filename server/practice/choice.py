"""Which facts a question is about. Plain functions: no database and no model."""

import re
from collections.abc import Collection, Sequence
from datetime import datetime
from typing import Protocol


class AFact(Protocol):
    source: str
    subject: str
    kind: str
    text: str
    piece: str
    by_person: bool
    position: int
    asked_at: datetime | None


# For each skill: the kinds of a fact that fit, the best one first. A fact without a kind is from
# the person and fits everywhere.
KINDS: dict[str, tuple[str, ...]] = {
    "cv.own-part": ("work", "result", "choice", "code"),
    "cv.choices": ("choice", "work", "code", "result"),
    "cv.code": ("code", "choice", "work", "result"),
    "cv.result": ("result", "work", "choice", "code"),
    "behavioural.steps": ("work", "code", "choice", "result"),
    "behavioural.reasons": ("choice", "work", "code", "result"),
    "behavioural.result": ("result", "work", "choice", "code"),
    "behavioural.learned": ("work", "choice", "result", "code"),
}
OTHERS = 5


def special(text: str) -> set[str]:
    """Names of technologies and such: with a capital, a digit or a sign inside."""
    words = re.findall(r"[\w+#.]*[\w+#]", text)
    return {
        word.casefold()
        for word in words
        if len(word) > 1 and re.search(r"[A-Z0-9+#]", word[:1] + word[1:])
    }


def plain(subject: str) -> str:
    """'Notes App' in the CV and 'notes-app' on GitHub are one project."""
    return re.sub(r"[\W_]+", "", subject.casefold())


def choose[F: AFact](topics: Sequence[str], facts: Sequence[F], needs: str) -> list[F | None]:
    """One main fact for each topic. A fact that no question used comes before a used one, and
    then another project than those of the questions before. With too few facts one of them serves
    two topics: a second question about the own project is better than one that names nothing.
    `needs`: the facts about the job."""
    wanted = special(needs)
    chosen: list[F | None] = []
    for topic in topics:
        kinds = KINDS[topic]
        subjects = [plain(fact.subject) for fact in chosen if fact]
        left = [fact for fact in facts if fact not in chosen] or facts

        def order(
            fact: F, kinds: tuple[str, ...] = kinds, subjects: list[str] = subjects
        ) -> tuple[object, ...]:
            return (
                fact.asked_at is not None,
                # Code is the only thing that a question about code can go deep into.
                kinds[0] == "code" and fact.kind != "code",
                fact.asked_at.timestamp() if fact.asked_at else 0,
                subjects.count(plain(fact.subject)),
                kinds.index(fact.kind) if fact.kind else 0,
                not wanted & special(f"{fact.subject} {fact.text}"),
                not fact.by_person,
                fact.position,
            )

        chosen.append(min(left, key=order) if left else None)
    return chosen


def others[F: AFact](main: F, facts: Collection[F]) -> list[F]:
    """More facts about the same project, so that the question fits to the whole."""
    same = [one for one in facts if one is not main and plain(one.subject) == plain(main.subject)]
    return same[:OTHERS] if main.subject else []
