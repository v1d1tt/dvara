"""Runs the programs of a problem on this computer: `python -m content.check --run problems`.

The solutions must pass all tests and a known mistake only the visible ones. The browser must give
the same results, and `web/tests/coding.spec.ts` checks that."""

import shutil
import subprocess
import sys
import tempfile
from collections.abc import Iterator
from pathlib import Path

from content.schema import Case, load_cases

COMPILER = shutil.which("clang++") or shutil.which("g++") or "clang++"
# The same header as in the browser, for a compiler without an own one.
HEADER = Path(__file__).parents[2] / "web/src/run/stdc++.h"
LIMIT = 2.0  # seconds for one test. The browser is slower and gives 5.
LIMIT_WITH_CHECKS = 20.0


class CannotRun(Exception):
    """The program did not compile."""


def same_output(printed: str, right: str) -> bool:
    """Spaces at the end of a line and empty lines at the end do not count."""

    def lines(text: str) -> list[str]:
        return [line.rstrip() for line in text.rstrip().split("\n")]

    return lines(printed) == lines(right)


def compiled(source: Path, work: Path, with_checks: bool) -> list[str]:
    binary = work / f"{source.stem}{'-checked' if with_checks else ''}"
    flags = ["-std=c++20", "-fno-exceptions", "-Wall", "-Wextra", "-Wno-sign-compare"]
    flags += ["-Wno-unused-parameter"]
    if with_checks:
        flags += ["-O1", "-g", "-fsanitize=address,undefined", "-fno-sanitize-recover=all"]
    else:
        flags += ["-O2"]
    if sys.platform == "darwin":
        (work / "bits").mkdir(exist_ok=True)
        shutil.copy(HEADER, work / "bits/stdc++.h")
        flags += ["-I", str(work)]
    command = [COMPILER, *flags, str(source), "-o", str(binary)]
    built = subprocess.run(command, capture_output=True, text=True, timeout=120)
    if built.returncode or built.stderr:
        raise CannotRun(f"the compiler says: {built.stderr.strip()[:600]}")
    return [str(binary)]


def command_for(source: Path, work: Path, with_checks: bool = False) -> list[str]:
    if source.suffix == ".py":
        return [sys.executable, "-I", str(source)]
    if source.suffix == ".js":
        # As in the browser, the program finds its input in `input`.
        start = "globalThis.input = require('fs').readFileSync(0, 'utf8');"
        ready = work / f"{source.stem}.cjs"
        ready.write_text(f"{start}\n(() => {{\n{source.read_text()}\n}})();\n")
        return ["node", str(ready)]
    return compiled(source, work, with_checks)


def fault_of(command: list[str], case: Case, limit: float) -> str:
    """Empty for the right output."""
    try:
        done = subprocess.run(
            command, input=case.input, capture_output=True, text=True, timeout=limit
        )
    except subprocess.TimeoutExpired:
        return f"needs more than {limit:g} s"
    if done.returncode:
        return f"stops with code {done.returncode}: {done.stderr.strip()[-300:]}"
    if not same_output(done.stdout, case.output):
        return f"prints {done.stdout[:60]!r}, right is {case.output[:60]!r}"
    return ""


def faults_of_programs(folder: Path) -> Iterator[str]:
    cases = load_cases(folder / "tests.json")
    with tempfile.TemporaryDirectory() as place:
        work = Path(place)

        def results(source: Path, with_checks: bool = False) -> list[str]:
            command = command_for(source, work, with_checks)
            limit = LIMIT_WITH_CHECKS if with_checks else LIMIT
            return [fault_of(command, case, limit) for case in cases]

        for source in sorted(folder.glob("*.*")):
            if source.suffix not in (".cpp", ".py", ".js"):
                continue
            try:
                found = results(source)
                if source.name == "solution.cpp":
                    checked = results(source, with_checks=True)
                    found = [one or two for one, two in zip(found, checked, strict=True)]
            except CannotRun as error:
                yield f"{source.name}: {error}"
                continue
            yield from (f"{source.name}: {text}" for text in judge(source.stem, cases, found))


def judge(kind: str, cases: list[Case], found: list[str]) -> Iterator[str]:
    """What is wrong with these results, for a solution, a starter or a known mistake."""
    visible = [fault for fault, case in zip(found, cases, strict=True) if case.visible]
    hidden = [fault for fault, case in zip(found, cases, strict=True) if not case.visible]
    if kind == "solution":
        for number, (fault, case) in enumerate(zip(found, cases, strict=True), 1):
            if fault:
                yield f"test {number} ({case.note}): {fault}"
    elif kind == "starter":
        yield from (f"must run: {fault}" for fault in found if fault and "prints" not in fault)
        if not any(visible):
            yield "already passes the visible tests"
    else:
        if any(visible):
            yield "fails a visible test, but only a hidden one should find it"
        if not any(hidden):
            yield "no hidden test finds this mistake"
