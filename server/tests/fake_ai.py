"""The AI services for the tests. They stand in the HTTP layer of httpx, so our own code runs
completely: addresses, headers, time limits and the check of the answer."""

import asyncio
import json
from collections.abc import Callable
from typing import Any

import httpx

from ai.models import GEMINI

type Play = Callable[[dict[str, Any]], httpx.Response | Exception | float]


class FakeAI:
    """`judge` and `bridge` say what happens. A test sets them, or one of `plays` for one model:
    it gives an answer, an error to raise, or the seconds that the service needs."""

    def __init__(self) -> None:
        self.shown: dict[int, int] = {}
        self.false_sentence = 0
        self.sentence = "You mentioned that the threads wait."
        self.words = "Both threads wait."
        self.plays: dict[str, list[Play]] = {}
        self.calls: list[tuple[str, dict[str, Any], httpx.Request]] = []

    @property
    def models(self) -> list[str]:
        """The models of the judges that were asked, in order."""
        return [model for model, _, request in self.calls if not is_bridge(request)]

    @property
    def bridges(self) -> int:
        return sum(is_bridge(request) for _, _, request in self.calls)

    async def handle(self, _: object, request: httpx.Request) -> httpx.Response:
        sent = await request.aread()
        _, run, listener = request.url.path.partition("/ai/run/")
        body = json.loads(sent) if sent.startswith(b"{") else {}
        model = listener or body["model"]
        self.calls.append((model, body, request))
        kind = "bridge" if is_bridge(request) else model
        plays = self.plays.get(kind, [])
        if plays:
            play = plays.pop(0) if len(plays) > 1 else plays[0]
            result = play(body)
            if isinstance(result, Exception):
                raise result
            if isinstance(result, httpx.Response):
                return result
            await asyncio.sleep(result)
        if run:
            return hears(self.words)
        if request.url.path.endswith("/audio/transcriptions"):
            return httpx.Response(200, json={"text": self.words})
        if kind == "bridge":
            return text(self.sentence, units=2)
        if request.url.host == "openrouter.ai":  # It knows no units.
            return httpx.Response(200, content=self.text_judge().content)
        return self.gemini(body) if model == GEMINI else self.text_judge()

    def gemini(self, body: dict[str, Any]) -> httpx.Response:
        answers: dict[str, Any] = {"level": {"type": "choice", "choice": "deep"}}
        for name in body["questions"]:
            kind, _, number = name.partition("_")
            if kind == "point":
                answers[name] = {"type": "noul", "noul": 0.9 if int(number) in self.shown else 0.1}
            elif kind == "where":
                place = self.shown.get(int(number), 0)
                answers[name] = {"type": "choice", "choice": f"s{place:02}" if place else "none"}
        answers["false_claim"] = {"type": "noul", "noul": 0.9 if self.false_sentence else 0.1}
        return httpx.Response(200, json={"answers": answers})

    def text_judge(self) -> httpx.Response:
        points = [{"n": n, "sentence": self.shown.get(n, 0)} for n in range(1, 6)]
        found = {"points": points, "false_sentence": self.false_sentence}
        return text(f"Here it is: {json.dumps(found)}", units=10)


def is_bridge(request: httpx.Request) -> bool:
    return b"You are a calm interviewer" in request.content


def text(content: str | None, units: float = 0) -> httpx.Response:
    body = {"choices": [{"message": {"content": content}}]}
    return httpx.Response(200, json=body, headers={"cf-ai-neurons": str(units)})


def hears(words: object, units: float = 5) -> httpx.Response:
    body = {"result": {"text": words}, "success": True}
    return httpx.Response(200, json=body, headers={"cf-ai-neurons": str(units)})


def status(code: int) -> Play:
    return lambda body: httpx.Response(code, json={"error": "a text with details"})


def says(content: str | None, units: float = 0) -> Play:
    return lambda body: text(content, units)


def cut(body: dict[str, Any]) -> Exception:
    return httpx.ReadError("cut")


def slow(seconds: float) -> Play:
    return lambda body: seconds
