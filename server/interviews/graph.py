"""The graph that runs one interview: wait for an answer, judge it, go on (ADR 0002).

The rows are the truth (`steps.py`). The state of the graph holds only the number of the turn, so
no answer is saved twice. If a server stops between a row and the graph, the graph is behind. Then
it runs the old steps again, they find their work done, and it catches up.
"""

import time
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any, TypedDict
from uuid import UUID

from asgiref.sync import sync_to_async
from django.db import close_old_connections
from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver
from langgraph.graph import END, START, StateGraph
from langgraph.runtime import Runtime
from langgraph.types import Command, interrupt
from psycopg import AsyncConnection

from ai.bridge import bridge
from ai.judge import judge
from interviews import steps
from interviews.graph_tables import connection_settings


class State(TypedDict):
    number: int
    goes_on: bool


@dataclass
class Work:
    """One run of the graph. It is not saved."""

    interview_id: UUID
    claim: UUID
    # For the log.
    model: str = ""
    judge_ms: int = 0
    bridge_ms: int = 0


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
        found = await judge(to_judge.answered, to_judge.mode, to_judge.google_service)
        work.judge_ms, work.model = ms_since(start), found.model
        await in_database(steps.save_judgement, *place, found)
    return {}


async def go_on(state: State, runtime: Runtime[Work]) -> dict[str, Any]:
    work = runtime.context
    place = (work.interview_id, state["number"], work.claim)
    text, units = "", 0.0
    if to_bridge := await in_database(steps.to_bridge, *place):
        start = time.perf_counter()
        made = await bridge(to_bridge.main_question, to_bridge.answer)
        work.bridge_ms = ms_since(start)
        text, units = made.text, made.units
    goes_on = await in_database(steps.save_next, *place, text, units)
    return {"number": state["number"] + 1, "goes_on": goes_on}


builder = StateGraph(State, context_schema=Work)
builder.add_node("ask", ask)
builder.add_node("judge", judge_answer)
builder.add_node("go_on", go_on)
builder.add_edge(START, "ask")
builder.add_edge("ask", "judge")
builder.add_edge("judge", "go_on")
builder.add_conditional_edges("go_on", lambda state: "ask" if state["goes_on"] else END)


async def run(work: Work, number: int) -> None:
    """Works on the answer of the turn `number`, until the next question waits or it is the end.

    Each run has its own connection: a pool belongs to one event loop and needs a start and a stop,
    and Django under ASGI has neither.
    """
    thread: Any = {"configurable": {"thread_id": str(work.interview_id)}}
    async with await AsyncConnection.connect(**connection_settings()) as connection:
        saver = AsyncPostgresSaver(connection)
        graph = builder.compile(checkpointer=saver)
        try:
            while True:
                saved = await graph.aget_state(thread)
                if saved.values and saved.values["number"] > number:
                    return
                todo: Any = None  # An error stopped a step: run it again.
                if not saved.values:
                    todo = State(number=number, goes_on=True)
                elif saved.interrupts:
                    todo = Command(resume=True)
                await graph.ainvoke(todo, thread, context=work, durability="exit")
        finally:
            # The trigger deletes the thread in the moment of the end. The graph can save after it.
            if not await in_database(steps.is_running, work.interview_id):
                await saver.adelete_thread(str(work.interview_id))
