"""The test of each model, once a day. It asks in the same form as an interview."""

import asyncio
import base64
import io
import logging
import time
import wave
from collections.abc import Awaitable, Callable
from dataclasses import dataclass

from ai.judge import Answered, gemini, text_model
from ai.models import GEMINI, GEMMA, GPT_OSS, LISTENER, LISTENER_BACKUP
from ai.service import Failed, WrongForm, hear_cloudflare

log = logging.getLogger(__name__)

TRIES = 3
LIMIT = 15.0  # seconds

SAMPLE = Answered(
    "What does an index in a database do?",
    "An index is a sorted copy of a column. The database finds a row in it without reading all.",
    ["With an index the database does not read every row."],
    ["With an index the database finds the row fast and does not read the whole table."],
)


@dataclass(frozen=True)
class Checked:
    model: str
    # Tries that failed before one worked. All of them when `ms` is None.
    failures: int
    ms: int | None
    units: float


def silence(seconds: int = 2) -> bytes:
    """A WAV file, 16 kHz with one channel, as the microphone sends it."""
    file = io.BytesIO()
    with wave.open(file, "wb") as sound:
        sound.setnchannels(1)
        sound.setsampwidth(2)
        sound.setframerate(16_000)
        sound.writeframes(bytes(2 * 16_000 * seconds))
    return file.getvalue()


async def _ask_gemini() -> float:
    return (await gemini(GEMINI, SAMPLE, LIMIT)).units


async def _ask_gemma() -> float:
    return (await text_model(GEMMA, SAMPLE, LIMIT)).units


async def _ask_gpt_oss() -> float:
    return (await text_model(GPT_OSS, SAMPLE, LIMIT)).units


async def _ask_listener() -> float:
    sound = base64.b64encode(silence()).decode()
    return (await hear_cloudflare(LISTENER, {"audio": sound, "language": "en"}, LIMIT))[1]


async def _ask_listener_backup() -> float:
    return (await hear_cloudflare(LISTENER_BACKUP, silence(), LIMIT))[1]


QUESTIONS: dict[str, Callable[[], Awaitable[float]]] = {
    GEMINI: _ask_gemini,
    GEMMA: _ask_gemma,
    GPT_OSS: _ask_gpt_oss,
    LISTENER: _ask_listener,
    LISTENER_BACKUP: _ask_listener_backup,
}


async def _check(model: str) -> Checked:
    units = 0.0
    for failures in range(TRIES):
        start = time.perf_counter()
        try:
            units += await QUESTIONS[model]()
        except Failed as error:
            units += error.units if isinstance(error, WrongForm) else 0
            log.warning("check_failed model=%s reason=%s", model, error.reason)
        else:
            ms = round((time.perf_counter() - start) * 1000)
            log.info("check model=%s ms=%d", model, ms)
            return Checked(model, failures, ms, units)
    return Checked(model, TRIES, None, units)


async def check_all() -> list[Checked]:
    return await asyncio.gather(*(_check(model) for model in QUESTIONS))
