"""The checker finds each fault that we plant in a copy of correct files, and the real content has
no fault."""

import json
import re
import shutil
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest

from content.check import find_faults
from content.library import HERE, cards, fields, problems
from content.schema import plain

EXAMPLES = Path(__file__).parent / "examples"
CARD, BRIEF = "cards/os/deadlock.toml", "briefs/short-links.toml"
CV, STORY = "patterns/cv/why-this-technology.toml", "patterns/behavioural/long-bug.toml"
PROBLEM = "problems/playlist-no-repeat"

type Plant = Callable[[Path], object]


def swap(file: str, old: str, new: str) -> Plant:
    def plant(root: Path) -> None:
        text = (root / file).read_text()
        assert old in text, f"{old!r} is not in {file}"
        (root / file).write_text(text.replace(old, new, 1))

    return plant


def cases(change: Callable[[list[dict[str, Any]]], object]) -> Plant:
    def plant(root: Path) -> None:
        path = root / PROBLEM / "tests.json"
        data = json.loads(path.read_text())
        change(data)
        path.write_text(json.dumps(data))

    return plant


def copy(old: str, new: str) -> Plant:
    def plant(root: Path) -> None:
        (root / new).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(root / old, root / new)

    return plant


def remove(file: str) -> Plant:
    return lambda root: (root / file).unlink()


def write(file: str, text: str) -> Plant:
    return lambda root: (root / file).write_text(text)


FORM: list[tuple[str, Plant, str]] = [
    ("wrong TOML", swap(CARD, 'title = "Deadlock"', "title = Deadlock"), "not correct TOML"),
    ("unknown field", swap(CARD, "level =", 'levle = "x"\nlevel ='), "levle: Extra inputs"),
    ("missing field", swap(CARD, 'level = "internship"\n', ""), "level: Field required"),
    ("unknown level", swap(CARD, '"internship"', '"junior"'), "level: Input should be"),
    (
        "point without its question",
        swap(CARD, 'ask = "What is each thread doing while the program stands still?"\n', ""),
        "ask: Field required",
    ),
    (
        "follow-up that is no question",
        swap(CARD, "while the program stands still?", "while the program stands still."),
        "only question mark is at the end",
    ),
    (
        "two questions in one",
        swap(CARD, "Why does it work, and what is its price?", "Why? What is its price?"),
        "only question mark is at the end",
    ),
    (
        "same question two times",
        swap(
            CARD,
            "What does each thread already have when everything stops?",
            "What is each thread doing while the program stands still?",
        ),
        "stands 2 times",
    ),
    ("no why point", swap(CARD, "why = true", "why = false"), "no point has 'why = true'"),
    (
        "two points",
        swap(
            STORY,
            '[[points]]\ntext = "The real cause of the bug."\nask = "What was the real cause in the end?"\n[[points]]\ntext = "The result, or what the person does differently now."\nask = "What changed in the way you work after this bug?"',
            "",
        ),
        "at least 3 items",
    ),
    (
        "point too long",
        swap(CARD, "Why that way works, or what it costs.", "word " * 40),
        "has 40 words",
    ),
    (
        "symbol in a spoken question",
        swap(CARD, "What is a deadlock, and", "What is a deadlock (100%), and"),
        "write these as words",
    ),
    ("question without an end", swap(CARD, "avoid it?", "avoid it"), "ends with a full stop"),
    (
        "question too long",
        swap(CARD, "What is a deadlock,", "word " * 33 + "What is a deadlock,"),
        "allowed are 4 to 35",
    ),
    (
        "answer without the expected words",
        swap(CARD, '"deadlock", "thread"', '"starvation", "semaphore"'),
        "uses 3 of the terms",
    ),
    (
        "reference too short",
        swap(CARD, "A deadlock is when", "A deadlock.\n'''\nold = '''"),
        "allowed are 60 to 170",
    ),
    (
        "long dash",
        swap(CARD, "in a circle, so none", "in a circle \u2014 so none"),
        "characters that we do not use",
    ),
    (
        "double quote",
        swap(CARD, "Another way is a timeout", 'Another "way" is a timeout'),
        "characters that we do not use",
    ),
    (
        "hidden character",
        swap(CARD, "Another way", "Another\u200b way"),
        "characters that we do not use",
    ),
    ("short form", swap(CARD, "for example one fixed", "e.g. one fixed"), "in full words"),
    (
        "easier names no point",
        swap(CARD, "points = [1, 3]", "points = [1, 9]"),
        "a point that does not exist",
    ),
    (
        "few words for the listener",
        swap(CARD, '"mutex", "lock order", "circular wait", ', ""),
        "terms: List should have at least 5",
    ),
    ("the same word two times", swap(CARD, '"mutex"', '"Deadlock"'), "'deadlock' stands 2 times"),
    (
        "weak source",
        swap(CARD, "https://pages.cs.wisc.edu", "https://www.geeksforgeeks.org"),
        "not a source that we trust",
    ),
    ("source without https", swap(CARD, "https://pages", "http://pages"), "sources.1.url"),
    ("no source", swap(CARD, "[[sources]]", "[other]"), "sources: Field required"),
    ("card in an unknown field", copy(CARD, "cards/misc/deadlock.toml"), "'misc' is not a field"),
    ("same card two times", copy(CARD, "cards/os/dead-lock.toml"), "nearly the same as"),
    ("name with capital letters", copy(CARD, "cards/os/DeadLock_2.toml"), "small letters"),
    (
        "place in a card",
        swap(CARD, "What is a deadlock", "In {project}, what is a deadlock"),
        "only CV questions have places",
    ),
    ("unknown place", swap(CV, "{technology}. Why", "{tool}. Why"), "unknown places ['tool']"),
    (
        "CV question without a place",
        swap(CV, "In {project} you used {technology}. Why", "Why"),
        "needs a place",
    ),
    ("CV question without 'fits'", swap(CV, "fits =", "# fits ="), "say for which facts"),
    (
        "unknown skill",
        swap(STORY, 'skill = "steps"', 'skill = "own-part"'),
        "is not a skill of 'behavioural'",
    ),
    (
        "short brief with two points",
        swap(
            BRIEF,
            'must make reading fast."\nask = "Which action happens most often, and what does that mean for your design?"\nwhy = true',
            'must make reading fast."\nask = "Which action happens most often, and what does that mean for your design?"\nwhy = true\nfull_only = true',
        ),
        "fewer than 3 points stay",
    ),
    (
        "deep part without a question",
        swap(BRIEF, 'question = "How do you make', '# question = "How do you make'),
        "phases.deep_part.question: Field required",
    ),
    (
        "unknown technique",
        swap(f"{PROBLEM}/problem.toml", '"sliding-window"', '"magic"'),
        "'magic' is not in names.toml",
    ),
    (
        "cost in words",
        swap(f"{PROBLEM}/problem.toml", 'time = "O(n)"', 'time = "linear"'),
        "best.time",
    ),
    (
        "missing phase",
        swap(f"{PROBLEM}/problem.toml", "[phases.cost]", "[phases.costs]"),
        "phases.cost",
    ),
    ("no solution in one language", remove(f"{PROBLEM}/solution.js"), "solution.js: is missing"),
    ("no known mistake", remove(f"{PROBLEM}/wrong.py"), "no known wrong solution"),
    (
        "mistake without its name",
        swap(f"{PROBLEM}/wrong.py", "# Mistake: ", "# "),
        "starts with 'Mistake: '",
    ),
    ("extra file", write(f"{PROBLEM}/notes.txt", "x"), "nobody needs"),
    ("one visible test", cases(lambda d: d.pop(0)), "1 visible tests"),
    ("few hidden tests", cases(lambda d: d.__delitem__(slice(5, None))), "3 hidden tests"),
    (
        "same input two times",
        cases(lambda d: d[3].update(input=d[2]["input"])),
        "the same input stands 2 times",
    ),
    ("hidden test first", cases(lambda d: d.insert(0, d.pop())), "must stand first"),
    (
        "test without a line break",
        cases(lambda d: d[4].update(output="6")),
        "must end with a line break",
    ),
    (
        "tests too big",
        cases(lambda d: d[-1].update(input="1 " * 120_000 + "\n")),
        "allowed are 200000",
    ),
    (
        "exceptions in C++",
        swap(
            f"{PROBLEM}/solution.cpp",
            "return best;",
            "try { return best; } catch (...) {} return 0;",
        ),
        "exceptions do not work",
    ),
    (
        "long in C++",
        swap(f"{PROBLEM}/solution.cpp", "int left = 0", "long left = 0"),
        "'long' has 32 bits",
    ),
    (
        "deeper recursion in Python",
        swap(
            f"{PROBLEM}/solution.py", "import sys\n", "import sys\nsys.setrecursionlimit(10**6)\n"
        ),
        "1,000 levels",
    ),
    (
        "other package in Python",
        swap(f"{PROBLEM}/solution.py", "import sys\n", "import sys\nimport numpy\n"),
        "standard library",
    ),
    (
        "Node in JavaScript",
        swap(f"{PROBLEM}/solution.js", "const n =", "const fs = require('fs');\nconst n ="),
        "the browser has no Node",
    ),
    (
        "Node behind two comments",
        swap(
            f"{PROBLEM}/solution.js",
            "const n =",
            "/* input */\n// numbers\nconst fs = require('fs');\nconst n =",
        ),
        "the browser has no Node",
    ),
]


@pytest.fixture
def root(tmp_path: Path) -> Path:
    shutil.copytree(EXAMPLES, tmp_path, dirs_exist_ok=True)
    for name in ("names.toml", CARD, "cards/db/index.toml"):
        (tmp_path / name).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(HERE / name, tmp_path / name)
    return tmp_path


def test_the_examples_are_correct(root: Path) -> None:
    assert find_faults(root) == []


@pytest.mark.parametrize(
    ("plant", "expected"), [(p, e) for _, p, e in FORM], ids=[n for n, *_ in FORM]
)
def test_the_checker_finds(root: Path, plant: Plant, expected: str) -> None:
    plant(root)
    assert expected in re.sub(r"\s+", " ", "\n".join(find_faults(root)))


def test_only_the_chosen_files_are_checked(root: Path) -> None:
    write(CARD, "x")(root)
    assert find_faults(root, ["cards/db", "briefs"]) == []
    assert len(find_faults(root, ["cards/os"])) == 1


def test_the_real_content_has_no_fault() -> None:
    assert find_faults(HERE) == []


def test_the_server_loads_every_card() -> None:
    assert len(cards()) == len(list(HERE.glob("cards/*/*.toml"))) >= 10
    assert list(fields()) == ["dsa", "os", "db"]
    assert all(topic.split(".")[0] in fields() for topic in cards())


def test_a_list_in_a_problem_keeps_its_lines() -> None:
    text = "One line\ngoes on.\n\nWith these rules:\n- The first\n  goes on too.\n- The second.\n"
    assert plain(text) == (
        "One line goes on.\n\nWith these rules:\n- The first goes on too.\n- The second."
    )
    assert problems()["closed-brackets"].text.statement.count("\n- ") == 3
