"""Checks the question content of Dvara.

uv run python -m content.check                     the form of all files, about 1 second
uv run python -m content.check cards/os            only these files or folders
uv run python -m content.check --links cards/os    also opens each source
uv run python -m content.check --run problems      also compiles and runs the programs
"""

import argparse
import json
import re
import tomllib
from collections import Counter
from collections.abc import Sequence
from concurrent.futures import ThreadPoolExecutor
from itertools import combinations
from pathlib import Path

import httpx
from pydantic import ValidationError

from content.programs import faults_of_programs
from content.schema import (
    Brief,
    Card,
    CodingPhases,
    DesignPhases,
    Names,
    Pattern,
    Point,
    Problem,
    Strict,
    load,
    load_cases,
)

NAME = re.compile(r"[a-z0-9]+(-[a-z0-9]+)*")
SLOTS = {"project", "technology", "feature", "file", "claim"}
SMALL_WORDS = set(
    "a an and are as at be but by can does do each for from has have how if in into is it its many "
    "more most not of on one or other so than that the their them then there they this to two use "
    "used what when where which who why will with without you your".split()
)
ENDINGS = ("cpp", "py", "js")
MAX_TESTS_BYTES = 200_000
STANDARD_PYTHON = (
    "sys|collections|heapq|bisect|math|itertools|functools|string|re|operator|typing|dataclasses"
)
FORBIDDEN = {
    "cpp": {
        r"\b(try|catch|throw)\b": "exceptions do not work in the browser",
        r"\bthread\b|pthread|\basync\b": "threads do not work in the browser",
        r"\blong\b": "'long' has 32 bits in the browser, use 'long long' or 'int'",
        r"#include\s*(?!<bits/stdc\+\+\.h>)\S+": "include only <bits/stdc++.h>",
        r"\b(system|fopen|freopen|rand)\s*\(": "no files, no system calls, no random numbers",
    },
    "py": {
        r"setrecursionlimit": "no problem may need more than 1,000 levels of recursion",
        r"\b(open|exec|eval|__import__)\s*\(": "no files and no hidden code",
        rf"^\s*(?:from|import)\s+(?!(?:{STANDARD_PYTHON})\b)\w+": (
            "import only simple parts of the standard library"
        ),
    },
    "js": {
        r"\brequire\b|\bprocess\b|^\s*import\b": (
            "the browser has no Node: read the text in 'input', print with console.log"
        ),
        r"\b(fetch|window|document|globalThis)\b": "the program sees no page and no network",
    },
}


class Check:
    """One run over a content folder. `faults` holds a line for each fault."""

    def __init__(self, root: Path) -> None:
        self.root = root
        self.faults: list[str] = []
        self.names = load(Names, root / "names.toml")

    def fault(self, where: Path | str, text: str) -> None:
        self.faults.append(f"{where}: {text}")

    def read[T: Strict](self, kind: type[T], path: Path) -> T | None:
        where = path.relative_to(self.root)
        try:
            return load(kind, path)
        except tomllib.TOMLDecodeError as error:
            self.fault(where, f"is not correct TOML: {error}")
        except FileNotFoundError:
            self.fault(where, "is missing")
        except ValidationError as error:
            self.report(error, where)
        return None

    def report(self, error: ValidationError, where: Path) -> None:
        for one in error.errors():
            place = ".".join(str(p + 1) if isinstance(p, int) else p for p in one["loc"])
            text = one["msg"].removeprefix("Value error, ")
            self.fault(where, f"{place}: {text}".removeprefix(": "))

    def name(self, path: Path) -> None:
        if not NAME.fullmatch(path.stem if path.is_file() else path.name):
            self.fault(
                path.relative_to(self.root),
                "the name may hold only small letters, digits and single hyphens",
            )

    def card(self, path: Path) -> Card | None:
        where = path.relative_to(self.root)
        if where.parts[1] not in self.names.fields:
            self.fault(where, f"'{where.parts[1]}' is not a field in names.toml")
        card = self.read(Card, path)
        if card:
            questions = [card.question, card.harder.question, card.easier.question]
            questions += asks(card.points)
            self.no_slots(where, questions)
            self.once(where, "questions", questions)
            self.once(where, "terms", card.terms)
            used = [term for term in card.terms if stands_in(term, card.reference)]
            if len(used) < 4:
                text = f"uses {len(used)} of the terms, at least 4 are needed, each one explained"
                self.fault(where, f"reference: {text}")
        return card

    def pattern(self, path: Path) -> Pattern | None:
        where = path.relative_to(self.root)
        group = where.parts[1]
        pattern = self.read(Pattern, path)
        if not pattern:
            return None
        if pattern.skill not in self.names.skills.get(group, {}):
            self.fault(where, f"skill: '{pattern.skill}' is not a skill of '{group}' in names.toml")
        questions = [pattern.question, pattern.harder.question, pattern.easier.question]
        questions += asks(pattern.points) + ([pattern.about] if pattern.about else [])
        self.once(where, "questions", questions)
        if group == "cv":
            used = {slot for question in questions for slot in re.findall(r"\{(\w*)\}", question)}
            if used - SLOTS:
                unknown, allowed = sorted(used - SLOTS), sorted(SLOTS)
                self.fault(where, f"question: unknown places {unknown}, allowed are {allowed}")
            if "{" not in pattern.question:
                self.fault(
                    where,
                    "question: a CV question names a real thing, "
                    "so it needs a place such as {project}",
                )
            if not pattern.fits:
                self.fault(where, "fits: say for which facts this question fits")
        else:
            self.no_slots(where, questions)
        return pattern

    def brief(self, path: Path) -> Brief | None:
        where = path.relative_to(self.root)
        brief = self.read(Brief, path)
        if brief:
            questions = [brief.phases.deep_part.question, *phase_asks(brief.phases)]
            self.no_slots(where, questions)
            self.once(where, "questions", questions)
            self.once(where, "terms", brief.terms)
        return brief

    def problem(self, folder: Path) -> Problem | None:
        where = folder.relative_to(self.root)
        problem = self.read(Problem, folder / "problem.toml")
        if problem:
            if problem.technique not in self.names.techniques:
                self.fault(where, f"technique: '{problem.technique}' is not in names.toml")
            self.no_slots(where, phase_asks(problem.phases))
            self.once(where, "questions", phase_asks(problem.phases))
            self.once(where, "terms", problem.terms)
        self.cases(folder / "tests.json")
        programs = {f"{kind}.{ending}" for kind in ("starter", "solution") for ending in ENDINGS}
        wrong = {path.name for path in folder.glob("wrong*.*")}
        if not wrong:
            self.fault(where, "has no known wrong solution (wrong.py, wrong.cpp or wrong.js)")
        for name in sorted(programs | wrong):
            self.code(folder / name)
        for name in sorted(wrong):
            if not re.match(r"(#|//) Mistake: \w", (folder / name).read_text()):
                self.fault(
                    where / name, "the first line must be a comment that starts with 'Mistake: '"
                )
        for path in folder.iterdir():
            if path.name not in {"problem.toml", "tests.json"} | programs | wrong:
                self.fault(where / path.name, "is a file that nobody needs")
        return problem

    def cases(self, path: Path) -> None:
        where = path.relative_to(self.root)
        try:
            cases = load_cases(path)
        except FileNotFoundError:
            return self.fault(where, "is missing")
        except json.JSONDecodeError as error:
            return self.fault(where, f"is not correct JSON: {error}")
        except ValidationError as error:
            return self.report(error, where)
        visible = [case for case in cases if case.visible]
        hidden = len(cases) - len(visible)
        if not 2 <= len(visible) <= 4:
            self.fault(where, f"has {len(visible)} visible tests, allowed are 2 to 4")
        if not 8 <= hidden <= 20:
            self.fault(where, f"has {hidden} hidden tests, allowed are 8 to 20")
        if cases[: len(visible)] != visible:
            self.fault(where, "the visible tests must stand first")
        if (size := path.stat().st_size) > MAX_TESTS_BYTES:
            self.fault(where, f"has {size} bytes, allowed are {MAX_TESTS_BYTES}")
        for text, count in Counter(case.input for case in cases).items():
            if count > 1:
                self.fault(where, f"the same input stands {count} times: {text[:40]!r}")
        for number, case in enumerate(cases, 1):
            for part, text in (("input", case.input), ("output", case.output)):
                if not text.endswith("\n") or not text.isascii():
                    self.fault(
                        where,
                        f"{number}.{part}: must end with a line break "
                        "and hold only simple characters",
                    )

    def code(self, path: Path) -> None:
        where = path.relative_to(self.root)
        if not path.exists():
            return self.fault(where, "is missing")
        text = path.read_text(encoding="utf-8")
        if not text.isascii():
            self.fault(where, "has characters that are not simple letters")
        longest = max((len(line) for line in text.splitlines()), default=0)
        if longest > 100:
            self.fault(where, f"has a line with {longest} characters, allowed are 100")
        if text.count("\n") > 120:
            self.fault(where, "is longer than 120 lines")
        for pattern, reason in FORBIDDEN[path.suffix[1:]].items():
            if found := re.search(pattern, without_comments(path.suffix, text), re.M):
                self.fault(where, f"'{found[0].strip()}': {reason}")

    def no_slots(self, where: Path, questions: list[str]) -> None:
        if any("{" in question for question in questions):
            self.fault(where, "question: only CV questions have places in braces")

    def once(self, where: Path, place: str, values: list[str]) -> None:
        for value, count in Counter(value.lower() for value in values).items():
            if count > 1:
                self.fault(where, f"{place}: '{value}' stands {count} times")

    def no_twins(self, cards: dict[Path, Card]) -> None:
        for (path1, one), (path2, two) in combinations(cards.items(), 2):
            share = alike(one, two)
            if one.title.lower() == two.title.lower() or share > 0.6:
                other = path2.relative_to(self.root)
                self.fault(
                    path1.relative_to(self.root),
                    f"is nearly the same as {other} ({share:.0%} of the words)",
                )

    def links(self, cards: dict[Path, Card]) -> None:
        links = [(path, source.url) for path, card in cards.items() for source in card.sources]
        with ThreadPoolExecutor(8) as pool:
            answers = pool.map(lambda link: open_link(link[1]), links)
            for (path, url), answer in zip(links, answers, strict=True):
                if answer != "200":
                    self.fault(path.relative_to(self.root), f"{url} answers {answer}")


def stands_in(term: str, text: str) -> bool:
    return bool(re.search(rf"(?<!\w){re.escape(term)}(e?s)?(?!\w)", text, re.I))


def asks(points: Sequence[Point]) -> list[str]:
    return [point.ask for point in points]


def phase_asks(phases: CodingPhases | DesignPhases) -> list[str]:
    return [ask for name in type(phases).model_fields for ask in asks(getattr(phases, name).points)]


def without_comments(ending: str, text: str) -> str:
    if ending == ".py":
        return re.sub(r"#.*", "", text)
    if ending == ".cpp":  # `long long` and `long double` are fine.
        return re.sub(r"\blong\s+(long|double)\b", "", re.sub(r"//[^\n]*", "", text))
    return re.sub(r"//.*", "", re.sub(r"/\*.*?\*/", "", text, flags=re.S))


def alike(one: Card, two: Card) -> float:
    """The share of the content words that two cards have in common."""

    def content(card: Card) -> set[str]:
        text = " ".join([card.title, card.question, *(point.text for point in card.points)])
        return {word.rstrip("s") for word in re.findall(r"[a-z+]+", text.lower())} - SMALL_WORDS

    a, b = content(one), content(two)
    return len(a & b) / min(len(a), len(b))


def open_link(url: str) -> str:
    try:
        headers = {"User-Agent": "Mozilla/5.0 (content check)"}
        return str(httpx.get(url, headers=headers, follow_redirects=True, timeout=25).status_code)
    except httpx.HTTPError as error:
        return type(error).__name__


def find_faults(
    root: Path, paths: Sequence[str] = (), links: bool = False, run: bool = False
) -> list[str]:
    """Checks the chosen files, or all files without a choice."""
    check = Check(root)
    chosen = [(root / path).resolve() for path in paths] or [root.resolve()]

    def asked(path: Path) -> bool:
        path = path.resolve()
        return any(one == path or one in path.parents or path in one.parents for one in chosen)

    files = {
        kind: [path for path in sorted(root.glob(pattern)) if asked(path)]
        for kind, pattern in (
            ("cards", "cards/*/*.toml"),
            ("briefs", "briefs/*.toml"),
            ("patterns", "patterns/*/*.toml"),
            ("problems", "problems/*/"),
        )
    }
    for path in (path for group in files.values() for path in group):
        check.name(path)
    cards = {path: card for path in files["cards"] if (card := check.card(path))}
    problems = [check.problem(path) for path in files["problems"]]
    briefs = [check.brief(path) for path in files["briefs"]]
    patterns = [check.pattern(path) for path in files["patterns"]]
    titles = [one.title for one in (*problems, *briefs, *patterns) if one]
    check.once(Path("titles"), "title", titles)
    check.no_twins(cards)
    if links:
        check.links(cards)
    if run:
        with ThreadPoolExecutor(4) as pool:
            folders = files["problems"]
            for path, found in zip(
                folders, pool.map(lambda path: list(faults_of_programs(path)), folders), strict=True
            ):
                check.faults += [f"{path.relative_to(root)}/{line}" for line in found]
    return check.faults


def main() -> int:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("paths", nargs="*", help="files or folders inside the content folder")
    parser.add_argument("--root", type=Path, default=Path(__file__).parent)
    parser.add_argument("--links", action="store_true", help="open each source")
    parser.add_argument("--run", action="store_true", help="compile and run the programs")
    args = parser.parse_args()
    faults = find_faults(args.root, args.paths, args.links, args.run)
    for line in faults:
        print("FAULT", line)
    print(f"{len(faults)} faults" if faults else "no faults")
    return 1 if faults else 0


if __name__ == "__main__":
    raise SystemExit(main())
