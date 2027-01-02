"""The tasks that work on an answer and on a report. They go on when the person leaves."""

import asyncio
import logging
import time
import traceback
from collections.abc import Coroutine, Mapping
from typing import Any
from uuid import UUID

from ai.judge import NobodyAnswered
from config.after import after_the_answer
from config.problems import Problem
from interviews import steps
from interviews.graph import NotComplete, Work, in_database, run, run_report

log = logging.getLogger(__name__)

# The task stops itself. `steps.CLAIM_TTL` is longer, so an older claim has no task any more.
LIMIT = 50.0  # seconds

_tasks: set[asyncio.Task[Any]] = set()  # asyncio itself keeps only weak references.


async def finish_anyway[T](work: Coroutine[Any, Any, T]) -> T:
    """A client that leaves cancels its request. The shield keeps that away from the work."""
    task = asyncio.create_task(work)
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)
    return await asyncio.shield(task)


async def answer(
    interview_id: UUID, number: int, text: str | None, signals: Mapping[str, int | None]
) -> bool:
    """False: the turn does not fit the state, and nothing changed."""

    async def work() -> bool:
        claim = await in_database(steps.take_answer, interview_id, number, text, signals)
        if claim:
            await _work_on(interview_id, number, claim)
        return claim is not None

    return await finish_anyway(work())


async def try_again(interview_id: UUID) -> bool:
    """Goes on with an answer or with a report that nobody works on."""

    async def work() -> bool:
        taken = await in_database(steps.take_again, interview_id)
        if taken:
            await _work_on(interview_id, *taken)
            return True
        # The page waits for this one and asks for the report in the meantime.
        claim = await in_database(steps.take_report, interview_id)
        if claim:
            await _write_report(interview_id, claim)
        return claim is not None

    return await finish_anyway(work())


async def _work_on(interview_id: UUID, number: int, claim: UUID) -> None:
    reasons: tuple[str, ...]
    start, one = time.perf_counter(), Work(interview_id, claim)
    result, units, reasons = "ok", 0.0, ()
    try:
        async with asyncio.timeout(LIMIT):
            await run(one, number)
    except steps.ClaimLost:
        result = "claim_lost"
    except NobodyAnswered as error:
        result, units, reasons = "no_judge", error.units, error.reasons
    except steps.NoOwnAccount:
        result, reasons = "no_own_account", ("removed",)
    except TimeoutError:
        result = "slow"
    except Exception as error:  # Whatever it is: the answer is safe, and the person can try again.
        _log_broken("turn_broken", error)
        result = "broken"
    if result not in ("ok", "claim_lost"):
        await in_database(steps.save_failure, interview_id, claim, units, reasons)
    total = round((time.perf_counter() - start) * 1000)
    log.info(
        "turn result=%s model=%s judge_ms=%d bridge_ms=%d database_ms=%d total_ms=%d",
        *(result, one.model or "none", one.judge_ms, one.bridge_ms),
        *(total - one.judge_ms - one.bridge_ms, total),
    )
    if one.is_last:
        await _report_comes_next(interview_id)


async def _report_comes_next(interview_id: UUID) -> None:
    """The call for the last answer does not wait for the writer: the page shows the numbers."""
    try:
        claim = await in_database(steps.take_report, interview_id)
    except Problem:  # No units. The page asks again and can say why.
        return
    if claim:
        await after_the_answer(finish_anyway(_write_report(interview_id, claim)))


async def _write_report(interview_id: UUID, claim: UUID) -> None:
    start, one = time.perf_counter(), Work(interview_id, claim)
    result = "ok"
    try:
        async with asyncio.timeout(LIMIT):
            await run_report(one)
    except steps.ClaimLost:
        result = "claim_lost"
    except NotComplete:
        result = "no_writer"
    except TimeoutError:
        result = "slow"
    except Exception as error:  # The numbers are safe, and the person can try again.
        _log_broken("report_broken", error)
        result = "broken"
    if result not in ("ok", "claim_lost"):
        await in_database(steps.save_report_failure, interview_id, claim, one.reasons)
    total = round((time.perf_counter() - start) * 1000)
    since_end = await in_database(steps.ms_since_the_end, interview_id)
    log.info("report result=%s total_ms=%d since_end_ms=%d", result, total, since_end)


def _log_broken(name: str, error: Exception) -> None:
    """Only the kind and the place: the message of an error can hold a text of the person."""
    place = traceback.extract_tb(error.__traceback__)[-1]
    log.error("%s kind=%s at=%s:%s", name, type(error).__name__, place.name, place.lineno)
