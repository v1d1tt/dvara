"""The made-up AI services as a program, for tests with a real server or a real browser.

    uv run python -m tests.fake_ai_server 8834

It is on 127.0.0.1 and knows nobody. The words in an answer decide what the judge finds:

    'first', 'second', 'third', 'fourth'   this point of the list is shown
    'wrong claim'                          there is a false claim

`POST /play` with {"play": "..."} changes what happens to the next calls: `normal`, `slow`, `hang`,
`json` (a wrong form), `429`, `500` or `cut`. Only the first judge fails with {"only_first": true}.
"""

import json
import re
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

from ai.models import GEMINI

POINTS = ("first", "second", "third", "fourth")
SLOW = 1.5  # seconds


class Service(BaseHTTPRequestHandler):
    play = "normal"
    only_first = False
    calls = 0

    def do_GET(self) -> None:
        self.reply(200, {"calls": Service.calls})

    def do_POST(self) -> None:
        body = json.loads(self.rfile.read(int(self.headers["content-length"])))
        if self.path == "/play":
            Service.play, Service.only_first = body["play"], body.get("only_first", False)
            return self.reply(200, {})
        Service.calls += 1
        play = Service.play
        if Service.only_first and body["model"] != GEMINI:
            play = "normal"
        if play == "slow":
            time.sleep(SLOW)
        elif play == "hang":
            time.sleep(60)
        elif play == "cut":
            self.connection.close()
            return
        elif play == "json":
            return self.reply(200, {"choices": [{"message": {"content": "No."}}]})
        elif play != "normal":
            return self.reply(int(play), {})
        self.reply(200, answer_to(body), {"cf-ai-neurons": "10"})

    def reply(self, status: int, body: Any, headers: dict[str, str] | None = None) -> None:
        data = json.dumps(body).encode()
        self.send_response(status)
        for name, value in ({"content-length": str(len(data))} | (headers or {})).items():
            self.send_header(name, value)
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, format: str, *args: Any) -> None:
        pass


def find(text: str, count: int) -> tuple[dict[int, int], int]:
    """The sentence for each shown point, and the sentence with a false claim."""
    spoken = text[text.index("<answer>") :].lower()
    shown: dict[int, int] = {}
    false_sentence = 0
    for number, sentence in re.findall(r"^s(\d+) (.*)$", spoken, re.M):
        for point, word in enumerate(POINTS[:count], 1):
            if word in sentence:
                shown.setdefault(point, int(number))
        if "wrong claim" in sentence:
            false_sentence = int(number)
    return shown, false_sentence


def answer_to(body: dict[str, Any]) -> dict[str, Any]:
    if body["model"] == GEMINI:
        count = sum(name.startswith("point_") for name in body["questions"])
        shown, false_sentence = find(body["input"], count)
        answers: dict[str, Any] = {"false_claim": {"noul": 0.9 if false_sentence else 0.1}}
        for point in range(1, count + 1):
            place = shown.get(point, 0)
            answers[f"point_{point}"] = {"noul": 0.9 if place else 0.1}
            answers[f"where_{point}"] = {"choice": f"s{place:02}" if place else "none"}
        return {"answers": answers}
    system, user = (message["content"] for message in body["messages"])
    if "calm interviewer" in system:
        content = "You mentioned something about the topic."
    else:
        count = len(re.findall(r"^\d+\. ", user.partition("\n\nPoints:\n")[2], re.M))
        shown, false_sentence = find(user, count)
        points = [{"n": n, "sentence": shown.get(n, 0)} for n in range(1, count + 1)]
        content = json.dumps({"points": points, "false_sentence": false_sentence})
    return {"choices": [{"message": {"content": content}}]}


if __name__ == "__main__":
    ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1])), Service).serve_forever()
