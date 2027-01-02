"""Asks a text model for an answer in a fixed form, and its backup when it fails.

The drafter of a team and the questions about a person's own work use it. Neither of them goes to
Google (ADR 0005).
"""

import logging
import re
import time
from collections.abc import Awaitable, Callable, Collection
from dataclasses import dataclass, field

from pydantic import BaseModel, ValidationError

from ai.models import drafters
from ai.service import Failed, WrongForm, ask_cloudflare, ask_openrouter

log = logging.getLogger(__name__)

# What OpenRouter says about an own account, and the code for the page.
REFUSALS = {"http_401": "own_account_refused", "http_402": "own_account_no_money"}


@dataclass
class Calls:
    """Who pays, which models rest, and what the calls used and saw."""

    key: str = ""
    down: Collection[str] = ()
    # Called right after each paid call, also a failed one.
    used: Callable[[float, tuple[str, ...], str], Awaitable[None]] | None = None
    reasons: list[str] = field(default_factory=list)

    async def report(self, units: float, failed: tuple[str, ...], worked: str) -> None:
        if self.used:
            await self.used(units, failed, worked)

    @property
    def refused(self) -> str | None:
        """Why the own account does not pay. The person can change that."""
        found = (REFUSALS[reason] for reason in self.reasons if reason in REFUSALS)
        return next(found, None) if self.key else None


@dataclass(frozen=True)
class Job:
    """What all calls of one kind share."""

    name: str  # For the log.
    system: str
    limits: tuple[float, float]  # Seconds, for the first model and for its backup.
    temperature: float = 0.4
    # After so many answers in a wrong form nobody is asked any more.
    most_wrong: int = 4


def without_marks(text: str, *marks: str) -> str:
    """The marks around the data must stay ours."""
    return re.sub(rf"<\s*/?\s*(?:{'|'.join(marks)})\s*>", " ", text, flags=re.I)


def _reason(error: ValueError) -> str:
    """Which rule it broke, for the log. Never a text of the answer."""
    if not isinstance(error, ValidationError):
        return str(error)
    first = error.errors(include_input=False, include_url=False)[0]
    place = ".".join(str(part) for part in first["loc"])
    why = first["msg"] if first["type"] == "value_error" else first["type"]
    return f"{place} {why}".strip()


async def ask[T: BaseModel](
    calls: Calls,
    job: Job,
    form: type[T],
    prompt: str,
    tokens: int,
    check: Callable[[T], None] | None = None,
) -> T | None:
    """A wrong form gets one more try. Every other failure goes to the backup at once. `check`
    raises ValueError for an answer that has the form and still breaks a rule.
    None: no model gave an answer that we can use."""
    models = sorted(drafters(bool(calls.key)), key=lambda model: model in calls.down)
    wrong_answers = 0
    for model, limit in zip(models, job.limits, strict=True):
        for _ in range(2):
            units, start = 0.0, time.perf_counter()
            try:
                more = {"temperature": job.temperature, "max_tokens": tokens}
                if calls.key:
                    text = await ask_openrouter(calls.key, model, job.system, prompt, limit, **more)
                else:
                    text, units = await ask_cloudflare(model, job.system, prompt, limit, **more)
                found = re.search(r"\{.*\}", text, re.S)
                try:
                    result = form.model_validate_json(found[0] if found else "")
                    if check:
                        check(result)
                except ValueError as error:  # Also the ValidationError of Pydantic.
                    log.info("%s_refused why=%s", job.name, _reason(error))
                    raise WrongForm(units) from None
            except Failed as error:
                calls.reasons.append(error.reason)
                wrong = isinstance(error, WrongForm)
                units = error.units if isinstance(error, WrongForm) else units
                ms = round((time.perf_counter() - start) * 1000)
                log.warning("%s_failed model=%s reason=%s ms=%d", job.name, model, error.reason, ms)
                await calls.report(units, () if wrong else (model,), "")
                if not wrong:
                    break
                wrong_answers += 1
                if wrong_answers >= job.most_wrong:
                    return None
            else:
                await calls.report(units, (), model)
                return result
    return None
