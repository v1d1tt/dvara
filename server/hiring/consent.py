"""The consent text. Each version is one file in `hiring/consent`, and it stays there."""

import tomllib
from functools import cache
from pathlib import Path

from ninja import Schema

HERE = Path(__file__).parent / "consent"
VERSION = "2027-01-02"  # The one that a candidate reads today.


class Part(Schema):
    title: str
    lines: list[str]


class Consent(Schema):
    version: str
    parts: list[Part]
    # The words next to the tick.
    agree: str


@cache
def text(version: str = VERSION) -> Consent:
    return Consent(version=version, **tomllib.loads((HERE / f"{version}.toml").read_text()))
