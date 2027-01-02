"""The line of a CV that the interviewer takes up before a question about the own work.

A rule chooses it and no model reads the CV. The question after it is the same for every candidate
of an opening, so the line only connects it with the work of this person.
"""

import re
from collections.abc import Collection

START = "Your CV says: "
LONGEST = 220  # A bridge has at most 300 characters.

# A line about something that somebody did. So no address, no list of skills and no heading.
_DID = re.compile(
    r"\b(?:built|build|made|developed|designed|implemented|created|wrote|led|improved|reduced|"
    r"added|deployed|automated|integrated|trained|optimi[sz]ed|migrated|tested|launched|"
    r"engineered|organi[sz]ed|worked|used|contributed)\b",
    re.I,
)
_CONTACT = re.compile(r"@|https?:|www\.|\+?\d[\d\s-]{8,}\d")


def _words(text: str) -> set[str]:
    return {word for word in re.findall(r"[a-z][a-z+#]{3,}", text.casefold())}


def line_about(question: str, cv: str, said: Collection[str]) -> str:
    """Empty when no line fits. `said`: a line comes only once in an interview."""
    wanted = _words(question)
    lines = [" ".join(re.sub(r"^[\W_]+", "", line).split()) for line in cv.splitlines()]
    found = [
        line
        for line in lines
        if 5 <= len(line.split()) <= 40
        and _DID.search(line)
        and not _CONTACT.search(line)
        and not any(_short(line) in one for one in said)
    ]
    if not found:
        return ""
    return f"{START}{_short(max(found, key=lambda line: len(wanted & _words(line))))}."


def _short(line: str) -> str:
    if len(line) > LONGEST:
        line = line[:LONGEST].rsplit(" ", 1)[0]
    return line.rstrip(" .,:;")
