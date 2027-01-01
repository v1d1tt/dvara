"""The task that works on an answer. It goes on when the person leaves."""

import asyncio
import logging
import time
import traceback
from collections.abc import Coroutine, Mapping
from typing import Any
from uuid import UUID

from ai.judge import NobodyAnswered
from interviews import steps
from interviews.graph import Work, in_database, run

log = logging.getLogger(__name__)

# The task stops itself. `steps.CLAIM_TTL` is longer, so an older claim has no task any more.
LIMIT = 50.0  # seconds

_tasks: set[asyncio.Task[bool]] = set()  # asyncio itself keeps only weak references.


async def _finish_anyway(work: Coroutine[Any, Any, bool]) -> bool:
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

    return await _finish_anyway(work())


async def try_again(interview_id: UUID) -> bool:
    async def work() -> bool:
        taken = await in_database(steps.take_again, interview_id)
        if taken:
            await _work_on(interview_id, *taken)
        return taken is not None

    return await _finish_anyway(work())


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
        # Only the kind and the place: the message of an error can hold a text of the person.
        place = traceback.extract_tb(error.__traceback__)[-1]
        log.error("turn_broken kind=%s at=%s:%s", type(error).__name__, place.name, place.lineno)
        result = "broken"
    if result not in ("ok", "claim_lost"):
        await in_database(steps.save_failure, interview_id, claim, units, reasons)
    total = round((time.perf_counter() - start) * 1000)
    log.info(
        "turn result=%s model=%s judge_ms=%d bridge_ms=%d database_ms=%d total_ms=%d",
        *(result, one.model or "none", one.judge_ms, one.bridge_ms),
        *(total - one.judge_ms - one.bridge_ms, total),
    )
