"""The cards and the written questions that an interview can ask. The server reads the files
once."""

from dataclasses import dataclass
from functools import cache
from pathlib import Path

from content.schema import Card, Case, Names, Pattern, Problem, load, load_cases

HERE = Path(__file__).parent


@cache
def names() -> Names:
    return load(Names, HERE / "names.toml")


@cache
def cards() -> dict[str, Card]:
    """All cards by their topic, for example `os.deadlock`."""
    return {
        f"{path.parent.name}.{path.stem}": load(Card, path)
        for path in sorted(HERE.glob("cards/*/*.toml"))
    }


def field_of(topic: str) -> str:
    return topic.partition(".")[0]


@cache
def fields() -> dict[str, str]:
    """The fields that have at least one card, with their names, in the order of names.toml."""
    used = {field_of(topic) for topic in cards()}
    return {field: name for field, name in names().fields.items() if field in used}


@cache
def patterns(type: str) -> dict[str, Pattern]:
    """The written questions about own work, for `cv` or `behavioural`. One of them takes the place
    of a question that no model wrote well."""
    return {path.stem: load(Pattern, path) for path in sorted(HERE.glob(f"patterns/{type}/*.toml"))}


@dataclass(frozen=True)
class WholeProblem:
    """A coding problem with its tests. `starters` holds the code at the start, for each
    language."""

    text: Problem
    cases: list[Case]
    starters: dict[str, str]


ENDINGS = {"cpp": "cpp", "python": "py", "javascript": "js"}


@cache
def problems() -> dict[str, WholeProblem]:
    """All problems by their name, for example `closed-brackets`."""
    return {
        path.parent.name: WholeProblem(
            load(Problem, path),
            load_cases(path.parent / "tests.json"),
            {
                language: (path.parent / f"starter.{ending}").read_text(encoding="utf-8")
                for language, ending in ENDINGS.items()
            },
        )
        for path in sorted(HERE.glob("problems/*/problem.toml"))
    }
