"""Makes the draft of a guide from a job description. Nothing here saves a guide: the page gets the
draft, and a member saves it after a look (`hiring/api.py`).

The calls take about 10 s together, so they happen in one request. It goes on when the page closes,
so that every used unit is counted.
"""

import asyncio
import logging
import time
from collections.abc import Sequence
from dataclasses import dataclass
from uuid import UUID, uuid4

from ai import drafter
from config.problems import Problem
from hiring import checks
from hiring.guide import Easier, Guide, Harder, Point, Question, Skill
from hiring.private_life import about
from interviews.graph import in_database
from limits import budget, model_state
from own_accounts.models import OwnAccount

log = logging.getLogger(__name__)

LIMIT = 60.0  # seconds. The page waits 70 s (web/src/api/client.ts).
MAX_SKILLS = 8
STORY = "A good answer tells the candidate's own story. It explains these things: "
# What OpenRouter says about an own account.
REFUSALS = {"http_401": "own_account_refused", "http_402": "own_account_no_money"}


@dataclass(frozen=True)
class Order:
    team_id: UUID
    email: str
    title: str
    description: str
    wishes: str


@dataclass(frozen=True)
class DraftedGuide:
    guide: Guide
    # Questions about private life that the server threw away.
    removed: int
    # Questions without points, because no model gave them.
    unfilled: int


def _begin(team_id: UUID, email: str, mark: UUID) -> str:
    """The key of the own account of the team, or a counted start on the free units."""
    account = OwnAccount.objects.filter(team_id=team_id).first()
    if account is None:
        budget.start_draft(team_id, email, mark)
        return ""
    if key := account.key():
        budget.start_own_draft(team_id, mark)
        return key
    raise Problem(409, "own_account_refused")


async def make(order: Order) -> DraftedGuide:
    mark, start = uuid4(), time.perf_counter()
    key = await in_database(_begin, order.team_id, order.email, mark)
    used = 0.0

    async def count(units: float, failed: tuple[str, ...], worked: str) -> None:
        nonlocal used
        used += units
        if not key:
            await in_database(budget.spend, None, "test_run", units)
            await in_database(model_state.saw, failed, worked)

    down = () if key else await in_database(model_state.down)
    calls = drafter.Calls(key=key, down=down, used=count)
    result = "failed"
    try:
        async with asyncio.timeout(LIMIT):
            draft = await _write(calls, order)
        result = "ok"
        return draft
    except TimeoutError:
        raise Problem(503, "draft_failed") from None
    except Problem as error:
        result = error.code
        raise
    finally:
        # A refused own account cost nothing. Its other failures may have cost money.
        if result in REFUSALS.values() if key else (result != "ok" and not used):
            await in_database(budget.forget_draft, mark)
        ms = round((time.perf_counter() - start) * 1000)
        log.info("draft result=%s own_account=%d units=%.0f ms=%d", result, bool(key), used, ms)


def _failed(calls: drafter.Calls) -> Problem:
    if calls.key:
        for reason in calls.reasons:
            if reason in REFUSALS:
                return Problem(409, REFUSALS[reason])
    return Problem(503, "draft_failed")


async def _write(calls: drafter.Calls, order: Order) -> DraftedGuide:
    plan = await drafter.plan(calls, order.description, order.wishes)
    if plan is None:
        raise _failed(calls)
    if not plan.job:
        raise Problem(422, "not_a_job")
    planned: list[tuple[str, drafter.PlanQuestion]] = []
    removed = 0
    for skill in plan.skills:
        for one in skill.questions:
            if about(skill.name, one.text):
                removed += 1
            else:
                planned.append((skill.name, one))
    planned = planned[: checks.MAIN_QUESTIONS]
    if not planned:
        raise _failed(calls)
    filled = await drafter.fill(calls, order.title, planned)
    if all(one is None for one in filled):
        raise _failed(calls)
    return assemble(planned, filled, removed)


def assemble(
    planned: Sequence[tuple[str, drafter.PlanQuestion]],
    filled: Sequence[drafter.Filled | None],
    removed: int = 0,
) -> DraftedGuide:
    """The guide from the answers of the models. Each text is checked again."""
    skills: dict[str, list[Question]] = {}
    unfilled = 0
    for (name, one), more in zip(planned, filled, strict=True):
        question = _question(one, more)
        if about(name, *checks.texts_of(question)):
            removed += 1
            continue
        unfilled += more is None
        skills.setdefault(name, []).append(question)
    names = list(skills)[:MAX_SKILLS]
    guide = Guide(skills=[Skill(name=name, questions=skills[name][:8]) for name in names])
    _fit_the_time(guide)
    return DraftedGuide(guide, removed, unfilled)


def _question(one: drafter.PlanQuestion, more: drafter.Filled | None) -> Question:
    question = Question(type=one.type, text=one.text, minutes=min(max(one.minutes, 1), 30))
    if more is None:
        return question
    question.points = [Point(**point.model_dump()) for point in more.points]
    # For an own story a model makes one up, and the judge would then look for that story.
    question.reference = (
        more.reference
        if one.type == "concepts"
        else STORY + " ".join(point.text for point in question.points)
    )
    if more.harder:
        question.harder = Harder(**more.harder.model_dump())
    if more.easier:
        question.easier = Easier(**more.easier.model_dump())
    return question


def _fit_the_time(guide: Guide) -> None:
    """The longest question gives up a minute, until the whole fits into an interview."""
    questions = [question for skill in guide.skills for question in skill.questions]
    while checks.minutes(guide) > checks.MINUTES:
        longest = max(questions, key=lambda question: question.minutes)
        longest.minutes -= 1
