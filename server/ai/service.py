"""One call to an AI service: plain HTTP, with a time limit for the whole call.

An error never holds the address, a key or a text. The log gets only its short reason.
"""

import asyncio
import json
import re
from dataclasses import dataclass
from typing import Any

import httpx
from django.conf import settings

GOOGLE = "https://generativelanguage.googleapis.com"
CLOUDFLARE = "https://api.cloudflare.com"
OPENROUTER = "https://openrouter.ai"
# Only providers that save nothing and train on nothing (ADR 0005). And never Google: it also runs
# Gemma there, and the pages promise that it gets no text of a candidate, a CV or a guide.
PRIVATE = {
    "data_collection": "deny",
    "zdr": True,
    "ignore": ["google-vertex", "google-ai-studio"],
}


class Failed(Exception):
    """The model gave no answer that we can use. `reason` is one word for the log."""

    def __init__(self, reason: str) -> None:
        super().__init__(reason)
        self.reason = reason


class WrongForm(Failed):
    """The model answered, but not in the form that we asked for."""

    def __init__(self, units: float = 0) -> None:
        super().__init__("wrong_form")
        self.units = units


@dataclass(frozen=True)
class Reply:
    body: Any
    # What the call used of the free units of the day at Cloudflare.
    units: float


async def post(
    url: str, headers: dict[str, str], body: dict[str, Any] | bytes, limit: float
) -> Reply:
    if not all(headers.values()):
        raise Failed("no_key")
    try:
        # httpx limits each step of a call. This limits the whole call.
        async with asyncio.timeout(limit), httpx.AsyncClient(timeout=limit) as client:
            if isinstance(body, bytes):
                headers = headers | {"Content-Type": "application/octet-stream"}
                answer = await client.post(url, headers=headers, content=body)
            else:
                answer = await client.post(url, headers=headers, json=body)
    except (TimeoutError, httpx.TimeoutException):
        raise Failed("slow") from None
    except httpx.HTTPError as error:
        raise Failed(type(error).__name__) from None
    if answer.status_code != 200:
        raise Failed(f"http_{answer.status_code}")
    units = _number(answer.headers.get("cf-ai-neurons"))
    try:
        return Reply(answer.json(), units)
    except ValueError:
        raise WrongForm(units) from None


def _number(text: str | None) -> float:
    try:
        return max(0.0, float(text or 0))
    except ValueError:
        return 0.0


async def ask_gemini(body: dict[str, Any], limit: float) -> Reply:
    address = settings.AI_ADDRESS or GOOGLE
    headers = {"x-goog-api-key": settings.GEMINI_API_KEY}
    return await post(f"{address}/v1beta/decisions", headers, body, limit)


async def ask_cloudflare(
    model: str, system: str, user: str, limit: float, **more: Any
) -> tuple[str, float]:
    """The text that the model wrote, and the units. Hidden thinking is off, or as low as the
    model allows: with it one answer takes 18 s."""
    thinking: dict[str, Any] = (
        {"reasoning_effort": "low"}
        if "gpt-oss" in model
        else {"chat_template_kwargs": {"enable_thinking": False}}
    )
    address = settings.AI_ADDRESS or CLOUDFLARE
    account, token = settings.CLOUDFLARE_ACCOUNT_ID, settings.CLOUDFLARE_API_TOKEN
    reply = await post(
        f"{address}/client/v4/accounts/{account}/ai/v1/chat/completions",
        {"Authorization": f"Bearer {token}" if account and token else ""},
        {"model": model, **thinking, **more, "messages": _messages(system, user)},
        limit,
    )
    return _text_of(reply), reply.units


async def ask_openrouter(
    key: str, model: str, system: str, user: str, limit: float, **more: Any
) -> str:
    """The same, paid by the own account of a person. It uses no units."""
    address = settings.AI_ADDRESS or OPENROUTER
    thinking = {"effort": "low"} if "gpt-oss" in model else {"enabled": False}
    reply = await post(
        f"{address}/api/v1/chat/completions",
        {"Authorization": f"Bearer {key}"},
        {
            "model": model,
            "reasoning": thinking,
            "provider": PRIVATE,
            **more,
            "messages": _messages(system, user),
        },
        limit,
    )
    return _text_of(reply)


def _messages(system: str, user: str) -> list[dict[str, str]]:
    return [{"role": "system", "content": system}, {"role": "user", "content": user}]


def _text_of(reply: Reply) -> str:
    try:
        text = reply.body["choices"][0]["message"]["content"]
    except (KeyError, IndexError, TypeError):
        raise WrongForm(reply.units) from None
    return text if isinstance(text, str) else ""


async def hear_cloudflare(
    model: str, body: dict[str, Any] | bytes, limit: float
) -> tuple[str, float]:
    """The words in a sound, and the units. Nothing here keeps the sound."""
    address = settings.AI_ADDRESS or CLOUDFLARE
    account, token = settings.CLOUDFLARE_ACCOUNT_ID, settings.CLOUDFLARE_API_TOKEN
    url = f"{address}/client/v4/accounts/{account}/ai/run/{model}"
    headers = {"Authorization": f"Bearer {token}" if account and token else ""}
    reply = await post(url, headers, body, limit)
    try:
        return _words(reply.body["result"]), reply.units
    except (KeyError, TypeError):
        raise WrongForm(reply.units) from None


async def hear_openrouter(key: str, model: str, body: dict[str, Any], limit: float) -> str:
    """The same, paid by the own account of a person."""
    address = settings.AI_ADDRESS or OPENROUTER
    headers = {"Authorization": f"Bearer {key}"}
    body = {"model": model, "provider": PRIVATE, **body}
    reply = await post(f"{address}/api/v1/audio/transcriptions", headers, body, limit)
    try:
        return _words(reply.body)
    except (KeyError, TypeError):
        raise WrongForm from None


def _words(found: Any) -> str:
    text = found["text"]
    return text if isinstance(text, str) else ""


def last_object(text: str) -> object:
    """The last JSON object in the text of a model. Gemma sometimes thinks aloud, and then it
    writes a better object below the first one. It also writes 02 for the number 2."""
    text = re.sub(r"(:\s*)0+(?=\d)", r"\1", text)
    found, place = None, text.find("{")
    while place >= 0:
        try:
            found, end = json.JSONDecoder().raw_decode(text, place)
        except ValueError:
            end = place + 1
        place = text.find("{", end)
    return found
