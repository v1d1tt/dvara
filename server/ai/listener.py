"""Turns one piece of speech into text (ADR 0006). The sound is only in memory, and no error and no
log line holds it or its words."""

import base64
import logging
import time
from collections.abc import Collection, Sequence
from dataclasses import dataclass
from functools import partial
from typing import Any

from ai.models import LISTENER, LISTENER_BACKUP, OWN_LISTENER
from ai.service import Failed, hear_cloudflare, hear_openrouter

log = logging.getLogger(__name__)

LIMIT = 12.0  # seconds. The slowest of 48 pieces needed 7.8 s.
BACKUP_LIMIT = 10.0


class NobodyHeard(Exception):
    """No model gave words. The units are gone anyway."""

    def __init__(self, units: float = 0, failed: Sequence[str] = ()) -> None:
        super().__init__()
        self.units, self.failed = units, failed


@dataclass(frozen=True)
class Heard:
    text: str
    model: str
    units: float
    # The models that failed before.
    failed: Sequence[str] = ()


def hint(terms: Sequence[str]) -> str:
    return f"Interview. Words that can come: {', '.join(terms)}." if terms else "Interview."


async def hear(
    wav: bytes,
    seconds: float,
    terms: Sequence[str],
    key: str | None = None,
    down: Collection[str] = (),
) -> Heard:
    """`key` is the one of an own account: then only that account hears the sound. `down` are the
    models that rest now. They go last."""
    sound = base64.b64encode(wav).decode()
    if key is not None:
        calls = [(OWN_LISTENER, partial(_own, key, sound, terms))]
    else:
        calls = [
            (LISTENER, partial(hear_cloudflare, LISTENER, _body(sound, terms), LIMIT)),
            (LISTENER_BACKUP, partial(hear_cloudflare, LISTENER_BACKUP, wav, BACKUP_LIMIT)),
        ]
        calls.sort(key=lambda call: call[0] in down)
    units, failed = 0.0, list[str]()
    for model, call in calls:
        start, result = time.perf_counter(), "ok"
        try:
            text, used = await call()
            return Heard(" ".join(text.split()), model, units + used, failed)
        except Failed as error:
            result, units = error.reason, units + getattr(error, "units", 0)
            failed.append(model)
        finally:
            spent = round((time.perf_counter() - start) * 1000)
            log.info("heard result=%s model=%s seconds=%.1f ms=%d", result, model, seconds, spent)
    raise NobodyHeard(units, failed)


def _body(sound: str, terms: Sequence[str]) -> dict[str, Any]:
    return {
        "audio": sound,
        "language": "en",
        # Without this filter the model invents a sentence for silence.
        "vad_filter": True,
        "condition_on_previous_text": False,
        "initial_prompt": hint(terms),
    }


async def _own(key: str, sound: str, terms: Sequence[str]) -> tuple[str, float]:
    if not key:
        raise Failed("no_key")
    audio = {"data": sound, "format": "wav"}
    body = {"input_audio": audio, "language": "en", "prompt": hint(terms)}
    return await hear_openrouter(key, OWN_LISTENER, body, LIMIT), 0.0
