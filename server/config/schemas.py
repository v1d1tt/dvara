import unicodedata
from typing import Annotated

from ninja import Schema
from pydantic import AfterValidator, ConfigDict, StringConstraints


class Input(Schema):
    """Everything that comes in. A field that we do not know is an error."""

    model_config = ConfigDict(extra="forbid")


# Some Indian scripts need these two to join letters in the right way.
JOINERS = "\u200c\u200d"


def is_visible(character: str) -> bool:
    """False for control characters and for those that turn the direction of a text around."""
    return character in JOINERS or unicodedata.category(character) not in {
        "Cc",
        "Cf",
        "Cs",
        "Zl",
        "Zp",
    }


def one_line(text: str) -> str:
    if not all(is_visible(character) for character in text):
        raise ValueError("no control characters")
    return text


def clean_text(text: str) -> str:
    """A long text can come from anywhere, for example from a PDF. So strange characters go away,
    and nobody loses an answer because of them."""
    return "".join(one for one in text if one in "\n\t" or is_visible(one)).strip()


def has_ink(text: str) -> str:
    if not any(unicodedata.category(character)[0] in "LNPS" for character in text):
        raise ValueError("nothing to see")
    return text


Line = Annotated[
    str, StringConstraints(strip_whitespace=True, max_length=200), AfterValidator(one_line)
]
Name = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=80),
    AfterValidator(one_line),
    AfterValidator(has_ink),
]
Answer = Annotated[
    str,
    StringConstraints(max_length=8000),
    AfterValidator(clean_text),
    AfterValidator(has_ink),
]
