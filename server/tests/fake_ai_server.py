"""The made-up AI services as a program, for tests with a real server or a real browser.

    uv run python -m tests.fake_ai_server 8834

It is on 127.0.0.1 and knows nobody. It also plays OpenRouter: each visit of `/auth` says yes and
gives the same key. With an own account the words 'no money' and 'no access' in an answer make the
call fail. The words in an answer decide what the judge finds:

    'first', 'second', 'third', 'fourth'   this point of the list is shown
    'wrong claim'                          there is a false claim

In a program, the words 'shows first' do the same for the block where they stand.

The listener always hears 'The first spoken words.'

A draft of a guide has two skills with a question each. A job description with the words 'no job'
gets the answer that it is no job.

`POST /play` with {"play": "..."} changes what happens to the next calls: `normal`, `slow`, `hang`,
`json` (a wrong form), `429`, `500` or `cut`. Only the first judge fails with {"only_first": true}.
`slow_writer` and `no_writer` change only the writer of the report.
"""

import json
import re
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any
from urllib.parse import parse_qs, urlsplit

from ai.models import GEMINI
from tests.fake_ai import FILLED, PLAN, found_in, question_about

POINTS = ("first", "second", "third", "fourth")
SLOW = 1.5  # seconds
# The tests search for it in answers, logs and files. It opens nothing.
OWN_KEY = "made-up-key-of-openrouter-for-tests-7f3a"
WORDS = {"text": "The first spoken words."}
BETTER = (
    "I would start with the short rule, then say why it holds, and then name one case where it "
    "does not work, with a small example."
)
REFUSALS = {"no money": 402, "no access": 401}


class Service(BaseHTTPRequestHandler):
    play = "normal"
    only_first = False
    calls = 0

    def do_GET(self) -> None:
        address = urlsplit(self.path)
        if address.path == "/auth":
            way_back = parse_qs(address.query)["callback_url"][0]
            return self.reply(302, {}, {"location": f"{way_back}&code=made-up-code"})
        self.reply(200, {"calls": Service.calls})

    def do_POST(self) -> None:
        sent = self.rfile.read(int(self.headers["content-length"]))
        listens = "/ai/run/" in self.path
        body: dict[str, Any] = {"model": ""} if listens else json.loads(sent)
        if self.path == "/play":
            Service.play, Service.only_first = body["play"], body.get("only_first", False)
            return self.reply(200, {})
        if self.path == "/api/v1/auth/keys":
            return self.reply(200, {"key": OWN_KEY})
        if self.path == "/api/v1/audio/transcriptions":
            return self.reply(200, WORDS)
        if self.path.startswith("/api/v1/"):
            asked = body["messages"][1]["content"].lower()
            for words, status in REFUSALS.items():
                if words in asked:
                    return self.reply(status, {})
            return self.reply(200, answer_to(body))
        Service.calls += 1
        if listens:
            return self.reply(200, {"result": WORDS}, {"cf-ai-neurons": "5"})
        play = Service.play
        if play.endswith("_writer"):
            is_writer = "prepare for a job" in str(body.get("messages"))
            plays = {"slow_writer": "slow", "no_writer": "500"}
            play = plays[play] if is_writer else "normal"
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


def find_lines(text: str, count: int) -> dict[int, str]:
    """The block of the program for each point that it shows."""
    shown: dict[int, str] = {}
    program = text.partition("<program>")[2].partition("</program>")[0].lower()
    for block in re.split(r"^(?=c\d+:$)", program, flags=re.M):
        for point, word in enumerate(POINTS[:count], 1):
            if f"shows {word}" in block:
                shown.setdefault(point, block.partition(":")[0])
    return shown


def answer_to(body: dict[str, Any]) -> dict[str, Any]:
    if body["model"] == GEMINI:
        count = sum(name.startswith("point_") for name in body["questions"])
        shown, false_sentence = find(body["input"], count)
        in_code = find_lines(body["input"], count)
        answers: dict[str, Any] = {
            "false_claim": {"noul": 0.9 if false_sentence else 0.1},
            "on_topic": {"noul": 0.9},
        }
        for point in range(1, count + 1):
            sentence = shown.get(point, 0)
            place = f"s{sentence:02}" if sentence else in_code.get(point, "none")
            answers[f"point_{point}"] = {"noul": 0.1 if place == "none" else 0.9}
            answers[f"where_{point}"] = {"choice": place}
        return {"answers": answers}
    system, user = (message["content"] for message in body["messages"])
    if "write the guide for one job interview" in system:
        content = json.dumps(draft_for(user))
    elif "You find facts" in system:
        content = json.dumps(found_in(user))
    elif "You prepare a practice job interview" in system:
        content = json.dumps(question_about(user))
    elif "calm interviewer" in system:
        content = "You mentioned something about the topic."
    elif "prepare for a job" in system:
        count = user.count("\nWhat was said:")
        content = json.dumps(
            {
                "reason": "You left out why it happens, and that is the main part.",
                **{f"better_answer_{n}": BETTER for n in range(1, count + 1)},
                "next_step": "Explain it aloud to a friend today.",
            }
        )
    else:
        count = len(re.findall(r"^\d+\. ", user.partition("\n\nPoints:\n")[2], re.M))
        shown, false_sentence = find(user, count)
        in_code = find_lines(user, count)
        points = [
            {"n": n, "sentence": shown.get(n) or in_code.get(n, 0)} for n in range(1, count + 1)
        ]
        content = json.dumps({"points": points, "false_sentence": false_sentence, "on_topic": True})
    return {"choices": [{"message": {"content": content}}]}


def draft_for(asked: str) -> dict[str, Any]:
    if "<job_description>" not in asked:
        return FILLED
    return {"job": False, "skills": []} if "no job" in asked else PLAN


if __name__ == "__main__":
    ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1])), Service).serve_forever()
