"""The question content of Dvara: what a card, a problem, a brief and a pattern hold.

The checker and the server use the same classes, so a file that passes the check also loads.
The rules for good texts are in FORMAT.md.
"""

import json
import re
import tomllib
from collections.abc import Callable
from pathlib import Path
from typing import Annotated, Literal, Self

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, model_validator

# Sites that copy questions or that nobody checks. A source must be a standard, the documentation,
# a paper, a course or a book.
WEAK_SOURCES = (
    "geeksforgeeks.org",
    "leetcode.com",
    "hackerrank.com",
    "interviewbit.com",
    "medium.com",
    "dev.to",
    "w3schools.com",
    "tutorialspoint.com",
    "javatpoint.com",
    "tpointtech.com",
    "programiz.com",
    "quora.com",
    "reddit.com",
    "stackoverflow.com",
    "hashnode.dev",
    "substack.com",
    "educative.io",
    "designgurus.io",
    "chatgpt.com",
)


# Texts


def plain(text: str) -> str:
    """Simple letters only. Line breaks inside a paragraph do not count. Empty lines do, and a
    line that starts with '- ' stays a line of its own."""
    parts = re.split(r"(\n\s*\n|\n(?=- ))", text.strip())
    text = "".join(
        ("\n" if part == "\n" else "\n\n") if place % 2 else " ".join(part.split())
        for place, part in enumerate(parts)
    )
    strange = sorted(set(re.findall(r'[^\x20-\x7e\n]|"', text)))
    if strange:
        raise ValueError(f"has characters that we do not use: {strange}")
    if short := re.search(r"\b(e\.g|i\.e|etc)\.", text):
        raise ValueError(f"write '{short[0]}' in full words")
    return text


def speakable(text: str) -> str:
    """The voice reads this text, so it holds words and no symbols. 'C++' is the only exception."""
    symbols = sorted(set(re.findall(r"[^A-Za-z0-9 ,.?':;{}-]", text.replace("C++", "C"))))
    if symbols:
        raise ValueError(f"is spoken by the voice, so write these as words: {symbols}")
    if text[-1] not in ".?":
        raise ValueError("is spoken, so it ends with a full stop or a question mark")
    return text


def one_question(text: str) -> str:
    if text.count("?") != 1 or text[-1] != "?":
        raise ValueError("is one question, so its only question mark is at the end")
    return text


def words(low: int, high: int) -> Callable[[str], str]:
    def check(text: str) -> str:
        count = len(text.split())
        if not low <= count <= high:
            raise ValueError(f"has {count} words, allowed are {low} to {high}")
        return text

    return check


Plain = Annotated[str, AfterValidator(plain)]
Title = Annotated[Plain, AfterValidator(words(1, 6))]
Term = Annotated[Plain, AfterValidator(words(1, 4))]
Terms = Annotated[list[Term], Field(min_length=5, max_length=12)]
Spoken = Annotated[Plain, AfterValidator(speakable), AfterValidator(words(4, 35))]
Ask = Annotated[
    Plain, AfterValidator(speakable), AfterValidator(one_question), AfterValidator(words(4, 25))
]
Idea = Annotated[Plain, AfterValidator(words(4, 35))]
Answer = Annotated[Plain, AfterValidator(words(60, 170))]
ShortAnswer = Annotated[Plain, AfterValidator(words(25, 110))]
Level = Literal["internship", "graduate", "experienced"]


class Strict(BaseModel):
    """An unknown field is an error, so a typing mistake in a file cannot hide."""

    model_config = ConfigDict(extra="forbid", frozen=True, strict=True)


# Parts


class Point(Strict):
    text: Idea
    # The follow-up question for a person who explained the rest but not this point.
    ask: Ask
    why: bool = False


def one_why(points: list[Point]) -> list[Point]:
    if not any(p.why for p in points):
        raise ValueError("no point has 'why = true'")
    return points


Points = Annotated[list[Point], Field(min_length=3, max_length=5), AfterValidator(one_why)]
FewPoints = Annotated[list[Point], Field(min_length=2, max_length=4), AfterValidator(one_why)]


class Harder(Strict):
    question: Spoken
    reference: ShortAnswer
    points: list[Idea] = Field(min_length=2, max_length=3)


class Easier(Strict):
    question: Spoken
    # The numbers of the main points that it leads to, counted from 1.
    points: list[int] = Field(min_length=1, max_length=2)


class Source(Strict):
    title: Annotated[Plain, AfterValidator(words(1, 16))]
    url: str = Field(pattern=r"^https://[^\s]+$")

    @model_validator(mode="after")
    def trusted(self) -> Self:
        host = self.url.split("/")[2].removeprefix("www.")
        if any(host == weak or host.endswith("." + weak) for weak in WEAK_SOURCES):
            raise ValueError(f"'{host}' is not a source that we trust")
        return self


def easier_fits(easier: Easier, points: list[Point]) -> None:
    if any(not 1 <= n <= len(points) for n in easier.points):
        raise ValueError(f"'easier.points' names a point that does not exist: {easier.points}")


# The four kinds of content


class Card(Strict):
    """One concept question."""

    title: Title
    level: Level
    question: Spoken
    reference: Answer
    terms: Terms
    points: Points
    harder: Harder
    easier: Easier
    sources: list[Source] = Field(min_length=1, max_length=2)

    @model_validator(mode="after")
    def fits(self) -> Self:
        easier_fits(self.easier, self.points)
        return self


class Pattern(Strict):
    """A CV question with places for facts, or a behavioural question. The interviewer says a
    fact of the person before it, for example 'From your CV: Built the search.'"""

    title: Title
    skill: str
    level: Level
    fits: Annotated[Plain, AfterValidator(words(3, 25))] | None = None
    question: Spoken
    # A behavioural question in its form after a fact. Empty: it does not fit to every fact.
    about: Spoken | None = None
    reference: ShortAnswer
    points: Points
    harder: Harder
    easier: Easier

    @model_validator(mode="after")
    def fits_together(self) -> Self:
        easier_fits(self.easier, self.points)
        return self


class Phase(Strict):
    reference: ShortAnswer
    points: Points


class PhaseWithFact(Strict):
    """The program adds a fact point to this phase, so the file holds one point less."""

    reference: ShortAnswer
    points: FewPoints


class CodingPhases(Strict):
    understand: Phase
    approach: Phase
    code: PhaseWithFact
    test: PhaseWithFact
    cost: Phase


class Best(Strict):
    """The best known cost."""

    time: str = Field(pattern=r"^O\([^()]*(\([^()]*\)[^()]*)*\)$")
    memory: str = Field(pattern=r"^O\([^()]*(\([^()]*\)[^()]*)*\)$")


class Case(Strict):
    """One test: what the program reads and what it must print."""

    input: str
    output: str
    visible: bool = False
    note: Annotated[Plain, AfterValidator(words(2, 25))]


class Problem(Strict):
    title: Title
    technique: str
    level: Level
    size: Literal["short", "full"]
    statement: Annotated[Plain, AfterValidator(words(35, 230))]
    input: Annotated[Plain, AfterValidator(words(5, 90))]
    output: Annotated[Plain, AfterValidator(words(3, 70))]
    limits: list[Annotated[Plain, AfterValidator(words(1, 25))]] = Field(min_length=2, max_length=7)
    mistakes: list[Idea] = Field(min_length=2, max_length=4)
    terms: Terms
    best: Best
    phases: CodingPhases


class BriefPoint(Point):
    full_only: bool = False  # the short interview leaves this point out


class BriefPhase(Strict):
    reference: ShortAnswer
    points: list[BriefPoint] = Field(min_length=3, max_length=5)

    @model_validator(mode="after")
    def both_sizes(self) -> Self:
        short = [p for p in self.points if not p.full_only]
        if len(short) < 3:
            raise ValueError("fewer than 3 points stay for the short interview")
        if not any(p.why for p in short):
            raise ValueError("no point with 'why = true' stays for the short interview")
        return self


class DeepPart(BriefPhase):
    question: Spoken


class DesignPhases(Strict):
    requirements: BriefPhase
    big_picture: BriefPhase
    deep_part: DeepPart
    bottlenecks: BriefPhase


class Task(Strict):
    task: Annotated[Plain, AfterValidator(words(20, 120))]
    facts: list[Annotated[Plain, AfterValidator(words(3, 25))]] = Field(min_length=3, max_length=8)


class Brief(Strict):
    title: Title
    level: Level
    terms: Terms
    short: Task
    full: Task
    phases: DesignPhases


class Names(Strict):
    levels: dict[str, str]
    fields: dict[str, str]
    techniques: dict[str, str]
    skills: dict[str, dict[str, str]]
    phases: dict[str, dict[str, Spoken]]
    # What the program adds to a phase of a coding problem.
    facts: dict[str, Point]


# Files


def load[T: Strict](kind: type[T], path: Path) -> T:
    return kind.model_validate(tomllib.loads(path.read_text(encoding="utf-8")))


def load_cases(path: Path) -> list[Case]:
    return [Case.model_validate(case) for case in json.loads(path.read_text(encoding="utf-8"))]
