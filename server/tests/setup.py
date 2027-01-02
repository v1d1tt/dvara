"""A student with a CV and a repo, for the tests. All calls go through the real routes."""

import json
from typing import Any

from django.test import Client

CV = """Asha Rao
Notes app: Built the search of the notes with Postgres for 40 students
Notes app: I chose Postgres over SQLite because two people write at once
Shop page: Wrote the cart and its tests during a summer job
"""
JOB = """Backend intern: You write Django services that talk to Postgres
Backend intern: You read code of others and review it every day
"""
SEARCH = """import re

def search(notes, word):
    with lock:
        return [note for note in notes if word in note.text.lower()]
"""
FILES = [
    {"path": "README.md", "text": "# Notes\nA small app that keeps notes and finds them again."},
    {"path": "src/search.py", "text": SEARCH},
]
REPO = {"name": "asha/notes", "commit": "c" * 40, "files": FILES}


def send(client: Client, method: str, path: str, body: object = None) -> Any:
    return client.generic(
        method, f"/api/practice/{path}", json.dumps(body or {}), "application/json"
    )


def good(answer: Any) -> Any:
    assert answer.status_code in (200, 201), answer.content
    return answer.json()
