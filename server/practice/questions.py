"""Writes the questions about the person's own work, before the interview starts.

A question that no model can write in two tries gets a written one from `content/patterns` in its
place. So an interview always starts, except when no model answers at all.
"""

import asyncio
import logging
import re
import time
from collections.abc import Collection, Sequence
from dataclasses import dataclass, field
from typing import Any
from uuid import UUID

from django.db import transaction
from django.utils import timezone

from ai import asker
from ai.forms import Calls
from config.problems import Problem
from content.library import names, patterns
from content.schema import Pattern
from interviews import steps
from interviews.graph import in_database, ms_since
from interviews.models import Interview, Question
from interviews.work import finish_anyway
from limits import budget, model_state
from practice.checks import shorten
from practice.choice import choose, others
from practice.models import Fact, Profile

log = logging.getLogger(__name__)

LIMIT = 35.0  # seconds, for one question with its second try and the backup.
LONGEST_START = 140  # characters of a fact, said before a fixed question.
ASKED = 6  # So many old questions go to the model, as 'asked before'.

AIMS = {
    "cv.own-part": "what the person built themself in this work, and what came from others, from a "
    "course or from a library",
    "cv.choices": "why the person made one technical choice in this work, what else was possible, "
    "and what the choice costs",
    "cv.code": "how one part of this work works inside, step by step, why it is built in this way, "
    "and where it breaks",
    "cv.result": "what came out of this work, how the person knows it, and what is still weak",
    "behavioural.steps": "one hard moment in this work: what happened, and which steps the person "
    "took themself",
    "behavioural.reasons": "one decision or one disagreement in this work, and the reasons of the "
    "person at that time",
    "behavioural.result": "what changed because of the person in this work, and how they know it",
    "behavioural.learned": "something that went wrong in this work or that others criticised, and "
    "what the person does differently since then",
}
DEEPER = {
    "cv": "a limit of this solution, a situation that it was not made for, or the other solution",
    "behavioural": "what the person would do in another way today, or how another person in this "
    "case saw it. Not a technical question",
}
# A cut fact does not end with 'and the' or 'because'.
CUT_END = re.compile(
    r"(?:[\s,;:]+(?:a|an|the|and|or|but|of|for|to|in|on|at|by|with|from|as|that|which|who|because"
    r"|so|its|their|is|are|was|were))+$",
    re.I,
)
# For the judge and the writer. The points do the rest.
STORY = (
    "Only the person knows their own story, so nobody has a model answer. "
    "A good answer is about one real case and explains these things: "
)


@dataclass(frozen=True)
class Plan:
    """What the questions of one interview are about. Read in one database step."""

    topics: Sequence[str]
    facts: Sequence[Fact | None]
    orders: Sequence[asker.Order | None]
    asked: Collection[str] = field(default=())


@dataclass(frozen=True)
class Made:
    """The texts of one question, ready for its row."""

    texts: dict[str, Any]
    fact: UUID | None


def _label(fact: Fact) -> str:
    about = f"{fact.subject}: " if fact.subject else ""
    source = {"cv": "CV", "repo": f"code, {fact.file or 'repo'}"}.get(fact.source, fact.source)
    told = " (written by the person, so it is right)" if fact.by_person else ""
    return f"{about}{fact.text} [{source}]{told}"


async def start(interview_id: UUID, by_voice: bool = False) -> bool:
    """Starts an interview, and writes its questions first if they are about the person's own work.
    It goes on when the page closes. False: the state does not fit, or another call does it."""
    return await finish_anyway(_start(interview_id, by_voice))


async def _start(interview_id: UUID, by_voice: bool) -> bool:
    writing = await in_database(steps.take_writing, interview_id)
    if writing is None:
        return await in_database(steps.start, interview_id, by_voice)
    start, made = time.perf_counter(), None

    async def count(units: float, failed: tuple[str, ...], worked: str) -> None:
        if not writing.key:
            await in_database(budget.spend, interview_id, "practice", units)
            await in_database(model_state.saw, failed, worked)

    try:
        what = await in_database(plan, interview_id)
        down = () if writing.key else await in_database(model_state.down)
        made = await write(Calls(writing.key, down, count), what)
        return await in_database(_save, interview_id, writing.claim, made)
    finally:
        if made is None:
            await in_database(steps.stop_writing, interview_id, writing.claim)
        log.info("questions made=%d ms=%d", len(made or ()), ms_since(start))


@transaction.atomic
def _save(interview_id: UUID, claim: UUID, made: Sequence[Made]) -> bool:
    if not steps.save_questions(interview_id, claim, [one.texts for one in made]):
        return False
    used = [one.fact for one in made if one.fact]
    Fact.objects.filter(id__in=used).update(asked_at=timezone.now())
    return True


def plan(interview_id: UUID) -> Plan:
    interview = Interview.objects.select_related("person").filter(id=interview_id).first()
    if interview is None or interview.person is None:  # Deleted in this moment.
        raise Problem(404, "not_found")
    person = interview.person
    topics = [
        question.topic for question in interview.questions.filter(parent=None).order_by("position")
    ]
    facts = list(person.facts.exclude(source="job").select_related("repo"))
    if interview.type == "cv" and not facts:
        raise Problem(409, "setup_first")
    needs = [fact.text for fact in person.facts.filter(source="job")]
    profile = Profile.objects.filter(person=person).first()
    level = names().levels.get(profile.level if profile else "", "Internship")
    chosen = choose(topics, facts, " ".join(needs))
    old = Question.objects.filter(interview__person=person, parent=None, type=interview.type)
    asked = list(old.exclude(text="").order_by("-id").values_list("text", flat=True)[:60])
    orders = [
        asker.Order(
            aim=AIMS[topic],
            deeper=DEEPER[interview.type],
            level=level,
            subject=fact.subject or (fact.repo.name.split("/")[-1] if fact.repo else ""),
            main=_label(fact),
            others=[_label(one) for one in others(fact, facts)],
            file=fact.file if fact.piece else "",
            code=fact.piece if topic == "cv.code" else "",
            job=needs[:6],
            asked=asked[:ASKED],
        )
        if fact
        else None
        for topic, fact in zip(topics, chosen, strict=True)
    ]
    return Plan(topics, chosen, orders, asked)


async def write(calls: Calls, plan: Plan) -> list[Made]:
    """Raises a Problem when no model answered at all. Then the interview does not start."""

    async def one(order: asker.Order | None) -> asker.Written | None:
        if order is None:
            return None
        try:
            async with asyncio.timeout(LIMIT):
                return await asker.write(calls, order)
        except TimeoutError:
            calls.reasons.append("slow")
            return None

    found = await asyncio.gather(*(one(order) for order in plan.orders))
    if any(plan.orders) and not any(found) and "wrong_form" not in calls.reasons:
        raise Problem(409, calls.refused) if calls.refused else Problem(503, "questions_failed")
    taken = set(plan.asked)
    made = []
    for topic, fact, written in zip(plan.topics, plan.facts, found, strict=True):
        texts = _of_model(written, fact) if written else _of_pattern(topic, fact, taken)
        taken.add(texts["text"])
        made.append(Made(texts, fact.id if fact else None))
    log.info("questions written=%d fixed=%d", sum(map(bool, found)), found.count(None))
    return made


def _of_model(written: asker.Written, fact: Fact | None) -> dict[str, Any]:
    points = [point.model_dump() for point in written.points]
    harder = written.harder.model_dump()
    return {
        "text": written.question,
        "reference": written.reference or STORY + " ".join(f"{one['text']}." for one in points),
        "points": points,
        "harder": harder
        | {
            "reference": written.harder.reference
            or STORY + " ".join(f"{one}." for one in harder["points"])
        },
        "easier": written.easier.model_dump(),
    }


def _said_first(fact: Fact) -> str:
    """The fact before a fixed question, so that this question is about the own work too. The fact
    passed the checks. Only signs that nobody can say are taken out."""
    repo = fact.repo.name.split("/")[-1] if fact.repo else ""
    about = fact.subject or repo
    if fact.by_person:
        start = f"You wrote about {about}" if about else "You wrote"
    elif repo:
        start = f"In the file {asker.file_name(fact.file)} of {repo}" if fact.file else f"In {repo}"
    else:
        start = f"From your CV, {about}" if about else "From your CV"
    short = shorten(asker.spoken(fact.text), LONGEST_START)
    if short != asker.spoken(fact.text):
        short = CUT_END.sub("", short)
    return f"{asker.spoken(start)}: {short.rstrip(' .,:;?!')}."


def _of_pattern(topic: str, fact: Fact | None, taken: Collection[str]) -> dict[str, Any]:
    type, _, skill = topic.partition(".")
    fitting = [pattern for pattern in patterns(type).values() if pattern.skill == skill]
    if fact is None:
        filled = [_fill(pattern, pattern.question, "your main project") for pattern in fitting]
    else:
        # A subject in a CV can be a job, and 'What problem does nurse solve?' is no question.
        project = fact.repo.name.split("/")[-1] if fact.repo else "this project"
        filled = [
            _fill(pattern, pattern.about or pattern.question, project)
            for pattern in fitting
            if pattern.about or type == "cv"
        ]
    # With another fact it is still the same question.
    new = (one for one in filled if not any(old.endswith(one["text"]) for old in taken))
    found = next(new, filled[0])
    return found | {"text": f"{_said_first(fact)} {found['text']}"} if fact else found


def _fill(pattern: Pattern, question: str, project: str) -> dict[str, Any]:
    def put(value: Any) -> Any:
        if isinstance(value, str):
            return value.replace("{project}", project)
        if isinstance(value, list):
            return [put(one) for one in value]
        return {key: put(one) for key, one in value.items()} if isinstance(value, dict) else value

    filled: dict[str, Any] = put(
        pattern.model_dump(include={"reference", "points", "harder", "easier"}) | {"text": question}
    )
    return filled
