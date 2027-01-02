"""The code of a coding interview: saving it, and what the judge, the rules and the report get.

Nobody runs code on the server. The browser of the person runs the tests and says which ones
passed. For own practice that is enough, and the report says who ran them (ADR 0007).
"""

from collections.abc import Sequence
from typing import Literal
from uuid import UUID

from django.db import transaction

from ai.judge import Program
from interviews.models import CodeSnapshot, CodingTask, Interview, Question, Turn

type Language = Literal["cpp", "python", "javascript"]

NAMES: dict[str, str] = {"cpp": "C++", "python": "Python", "javascript": "JavaScript"}
# Three times the largest finished program. A judge reads it with each answer: 6,000 characters
# cost 48 units, so a whole interview stays inside its reservation (`limits/budget.py`).
MOST_CHARACTERS = 6_000
MOST_RUNS = 20  # The newest ones stay.
LINES_OF_A_BLOCK = 10
MOST_BLOCKS = 60


# Saving


@transaction.atomic
def save(
    interview: Interview, version: int, language: Language, code: str, passed: Sequence[bool] = ()
) -> int | None:
    """The new version. None: another tab saved a newer state. `passed` belongs to exactly this
    code, so a later change of the code takes it away. Call it with the locked interview."""
    task = CodingTask.objects.select_for_update().get(interview=interview)
    if task.version != version:
        return None
    is_same = task.language == language and task.code == code
    if not (is_same and not passed):
        task.passed = list(passed)
    task.language = language
    task.codes[language] = code
    task.version += 1
    task.save()
    if passed:
        CodeSnapshot.objects.create(task=task, language=language, code=code, passed=task.passed)
        runs = task.snapshots.filter(turn=None).order_by("-id").values_list("id", flat=True)
        task.snapshots.filter(id__in=list(runs[MOST_RUNS:])).delete()
    return task.version


def fits(task: CodingTask, passed: Sequence[bool]) -> bool:
    """If the results are for the visible tests or for all tests."""
    return len(passed) in (0, visible_tests(task), len(task.tests))


def visible_tests(task: CodingTask) -> int:
    return sum(test["visible"] for test in task.tests)


def keep_with_answer(interview_id: UUID, turn: Turn) -> None:
    """The code at the moment of an answer. Nothing while the person has written no code."""
    task = CodingTask.objects.filter(interview=interview_id).first()
    if task is None or not has_own_code(task):
        return
    CodeSnapshot.objects.create(
        task=task, turn=turn, language=task.language, code=task.code, passed=task.passed
    )


def has_own_code(task: CodingTask) -> bool:
    return bool(task.code.strip()) and task.code != task.starters.get(task.language)


# The facts


def results(snapshot: CodeSnapshot, fact: str) -> list[bool]:
    """The results of the visible or the hidden tests. Empty: they did not run."""
    count = visible_tests(snapshot.task)
    found: list[bool] = snapshot.passed[:count] if fact == "visible" else snapshot.passed[count:]
    return found


def proved(turn: Turn, points: Sequence[dict[str, object]]) -> list[int]:
    """The points that the test results of this answer prove. No model and no word of the person
    can do it."""
    snapshot = snapshot_of(turn)
    if snapshot is None or not all(results(snapshot, "visible")):
        return []
    return [
        number
        for number, point in enumerate(points, 1)
        if point.get("fact") and (found := results(snapshot, str(point["fact"]))) and all(found)
    ]


def snapshot_of(turn: Turn) -> CodeSnapshot | None:
    return CodeSnapshot.objects.select_related("task").filter(turn=turn).first()


# The blocks


def blocks(code: str) -> list[tuple[int, int]]:
    """The first and the last line of each block, from 1. An empty line ends a block, and a long
    block is cut. Together they hold every line with text."""
    lines = code.split("\n")
    most = max(LINES_OF_A_BLOCK, -(-len(lines) // MOST_BLOCKS))
    found: list[tuple[int, int]] = []
    for number, line in enumerate(lines, 1):
        if not line.strip():
            continue
        first, last = found[-1] if found else (0, 0)
        if found and last == number - 1 and number - first < most:
            found[-1] = (first, number)
        else:
            found.append((number, number))
    return found if len(found) <= MOST_BLOCKS else _joined(found)


def _joined(found: list[tuple[int, int]]) -> list[tuple[int, int]]:
    """Code with an empty line after every line has too many blocks."""
    size = -(-len(found) // MOST_BLOCKS)
    parts = [found[i : i + size] for i in range(0, len(found), size)]
    return [(part[0][0], part[-1][1]) for part in parts]


def lines_of(code: str, first: int, last: int) -> str:
    return "\n".join(code.split("\n")[first - 1 : last])


# What the judge reads


def program_of(turn: Turn) -> Program | None:
    snapshot = snapshot_of(turn)
    if snapshot is None:
        return None
    return Program(NAMES[snapshot.language], snapshot.code, blocks(snapshot.code))


def problem_text(task: CodingTask) -> str:
    text = task.text
    return "\n".join(
        [
            text["title"],
            text["statement"].strip(),
            f"Input: {text['input']}",
            f"Output: {text['output']}",
            f"Limits: {'; '.join(text['limits'])}",
        ]
    )


# The follow-up


def ask_with_lines(main: Question, number: int, turns: Sequence[Turn]) -> str:
    """The ask of a point. When the judge saw where the code deals with it, the ask names these
    lines. They must still be the same in the code that the person sees."""
    ask: str = main.points[number - 1]["ask"]
    for turn in reversed(turns):
        place = next((one["lines"] for one in turn.near if one["point"] == number), None)
        if place and (snapshot := snapshot_of(turn)):
            first, last = place
            task = snapshot.task
            same = lines_of(task.code, first, last) == lines_of(snapshot.code, first, last)
            if task.language == snapshot.language and same:
                where = f"line {first}" if first == last else f"lines {first} to {last}"
                return f"Look at {where} of your code. {ask}"
    return ask
