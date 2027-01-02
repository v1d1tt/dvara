"""The graph that runs one interview: wait for an answer, judge it, go on, and write the report at
the end (ADR 0002).

The rows are the truth (`steps.py`). The state of the graph holds only the number of the turn, so
no answer is saved twice. If a server stops between a row and the graph, the graph is behind. Then
it runs the old steps again, they find their work done, and it catches up.
"""

import time
from collections.abc import AsyncIterator, Callable, Collection
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from typing import Any, TypedDict
from uuid import UUID

from asgiref.sync import sync_to_async
from django.db import close_old_connections
from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver
from langgraph.graph import END, START, StateGraph
from langgraph.runtime import Runtime
from langgraph.types import Command, Send, interrupt
from psycopg import AsyncConnection

from ai.bridge import bridge
from ai.judge import NobodyAnswered, judge
from ai.models import INTERVIEWER, Mode
from ai.writer import NobodyWrote, write
from interviews import steps
from interviews.graph_tables import connection_settings
from limits import budget, model_state


class State(TypedDict):
    number: int
    # False: no more answers. The next run writes the report.
    goes_on: bool
    # The skills that have no words yet.
    skills: list[int]


class OneSkill(TypedDict):
    skill: int


@dataclass
class Work:
    """One run of the graph. It is not saved."""

    interview_id: UUID
    claim: UUID
    # For the log.
    model: str = ""
    judge_ms: int = 0
    bridge_ms: int = 0
    # The models that rest now.
    down: Collection[str] = ()
    # This run asked the last question or had the last answer.
    is_last: bool = False
    # Why the writer gave no words for some skill.
    reasons: list[str] = field(default_factory=list)


def ms_since(start: float) -> int:
    return round((time.perf_counter() - start) * 1000)


async def in_database[**P, T](step: Callable[P, T], *args: P.args, **kwargs: P.kwargs) -> T:
    """Runs a step in a thread of its own: the task can live longer than its request."""

    def run() -> T:
        try:
            return step(*args, **kwargs)
        finally:
            close_old_connections()

    return await sync_to_async(run, thread_sensitive=False)()


async def ask(state: State) -> dict[str, Any]:
    # This step runs again from its first line when the answer is there. So it does nothing else.
    interrupt(state["number"])
    return {}


async def judge_answer(state: State, runtime: Runtime[Work]) -> dict[str, Any]:
    work = runtime.context
    place = (work.interview_id, state["number"], work.claim)
    if to_judge := await in_database(steps.to_judge, *place):
        start = time.perf_counter()
        ask, key = to_judge, to_judge.key
        work.down = () if key else await in_database(model_state.down)
        try:
            found = await judge(ask.answered, ask.mode, ask.google_service, key, work.down)
        except NobodyAnswered as error:
            await count(work, ask.mode, error.units, error.failed, own_account=bool(key))
            raise
        finally:
            work.judge_ms = ms_since(start)
        work.model = found.model
        await count(work, ask.mode, found.units, found.failed, found.model, own_account=bool(key))
        await in_database(steps.save_judgement, *place, found)
    return {}


async def count(
    work: Work,
    mode: Mode,
    units: float,
    failed: Collection[str] = (),
    worked: str = "",
    *,
    own_account: bool = False,
) -> None:
    """Right after the call, and not together with the result: the units are gone also when the
    interview is over or deleted. Own accounts say nothing about our models."""
    if not own_account:
        await in_database(budget.spend, work.interview_id, mode, units)
        await in_database(model_state.saw, failed, worked)


async def go_on(state: State, runtime: Runtime[Work]) -> dict[str, Any]:
    work = runtime.context
    place = (work.interview_id, state["number"], work.claim)
    text, units = "", 0.0
    to_bridge = await in_database(steps.to_bridge, *place)
    # It has no backup: the follow-up also stands alone.
    if to_bridge and (to_bridge.key or INTERVIEWER not in work.down):
        start = time.perf_counter()
        made = await bridge(to_bridge.main_question, to_bridge.answer, to_bridge.key)
        work.bridge_ms = ms_since(start)
        text, units = made.text, made.units
        await count(work, to_bridge.mode, units, own_account=bool(to_bridge.key))
    goes_on = await in_database(steps.save_next, *place, text, units)
    work.is_last = not goes_on
    return {"number": state["number"] + 1, "goes_on": goes_on}


# The report. Its numbers are there before this.


class NotComplete(Exception):
    """A skill has no words. The others are saved."""


async def find_skills(state: State, runtime: Runtime[Work]) -> dict[str, Any]:
    work = runtime.context
    work.down = await in_database(model_state.down)
    skills = await in_database(steps.skills_to_write, work.interview_id, work.claim)
    return {"skills": skills}


def each_skill(state: State) -> list[Send] | str:
    return [Send("write", OneSkill(skill=one)) for one in state["skills"]] or "finish"


async def write_words(state: OneSkill, runtime: Runtime[Work]) -> dict[str, Any]:
    """All skills at the same time. One that fails must not stop the others: an error here would
    cancel them. So this step only remembers the reason, and `finish` sees what is missing."""
    work = runtime.context
    place = (work.interview_id, state["skill"], work.claim)
    try:
        to_write = await in_database(steps.to_write, *place)
    except steps.NoOwnAccount:
        work.reasons.append("removed")
        return {}
    if to_write is None:
        return {}
    mode, key = to_write.mode, to_write.key
    try:
        written = await write(to_write.skill, key, () if key else work.down)
    except NobodyWrote as error:
        await count(work, mode, error.units, error.failed, own_account=bool(key))
        work.reasons.extend(error.reasons)
        return {}
    await count(work, mode, written.units, written.failed, written.model, own_account=bool(key))
    await in_database(steps.save_words, *place, written)
    return {}


async def finish(state: State, runtime: Runtime[Work]) -> dict[str, Any]:
    work = runtime.context
    if not await in_database(steps.save_report, work.interview_id, work.claim):
        raise NotComplete
    return {}


builder = StateGraph(State, context_schema=Work)
builder.add_node("ask", ask)
builder.add_node("judge", judge_answer)
builder.add_node("go_on", go_on)
builder.add_node("find_skills", find_skills)
builder.add_node("write", write_words)
builder.add_node("finish", finish)
builder.add_conditional_edges(START, lambda state: "ask" if state["goes_on"] else "find_skills")
builder.add_edge("ask", "judge")
builder.add_edge("judge", "go_on")
builder.add_conditional_edges("go_on", lambda state: "ask" if state["goes_on"] else END)
builder.add_conditional_edges("find_skills", each_skill, ["write", "finish"])
builder.add_edge("write", "finish")
builder.add_edge("finish", END)


@asynccontextmanager
async def graph_of(interview_id: UUID) -> AsyncIterator[tuple[Any, Any]]:
    """The graph with its thread.

    Each run has its own connection: a pool belongs to one event loop and needs a start and a stop,
    and Django under ASGI has neither.
    """
    thread: Any = {"configurable": {"thread_id": str(interview_id)}}
    async with await AsyncConnection.connect(**connection_settings()) as connection:
        saver = AsyncPostgresSaver(connection)
        try:
            yield builder.compile(checkpointer=saver), thread
        finally:
            # The trigger deletes the thread in the moment of the end. The graph can save after it.
            if not await in_database(steps.needs_thread, interview_id):
                await saver.adelete_thread(str(interview_id))


async def run(work: Work, number: int) -> None:
    """Works on the answer of the turn `number`, until the next question waits or it is the end."""
    async with graph_of(work.interview_id) as (graph, thread):
        while True:
            saved = await graph.aget_state(thread)
            if saved.values and saved.values["number"] > number:
                return
            todo: Any = None  # An error stopped a step: run it again.
            if not saved.values:
                todo = State(number=number, goes_on=True, skills=[])
            elif saved.interrupts:
                todo = Command(resume=True)
            await graph.ainvoke(todo, thread, context=work, durability="exit")


async def run_report(work: Work) -> None:
    """Writes the words that are missing. It begins at the start of the graph, wherever the thread
    stopped: the person can end an interview while a question is open or after a failure."""
    async with graph_of(work.interview_id) as (graph, thread):
        todo = State(number=0, goes_on=False, skills=[])
        await graph.ainvoke(todo, thread, context=work, durability="exit")
