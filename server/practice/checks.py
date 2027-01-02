"""What may become a fact, and where its quote stands in the source. Plain functions: no database
and no model. A model only proposes a fact. These rules decide."""

import re

from config.schemas import clean_text

LONGEST_TEXT = 300
LONGEST_QUOTE = 200
# Of a file: this many lines before and after the quoted line, and no more characters.
LINES_BEFORE, LINES_AFTER = 6, 16
LONGEST_PIECE = 1_400

# The interview does not need them, and the page offers to take them out before.
CONTACT = re.compile(r"[\w.+-]+@[\w-]+\.\w+|https?:|www\.|(?:\+?\d[\s().-]?){10,}")
PRIVATE = re.compile(
    r"\b(?:married|unmarried|marital|husband|wife|spouse|religion|religious|caste|hindu|muslim"
    r"|christian|sikh|jain|buddhist|nationality|date of birth|born (?:in|on)|years old|blood group"
    r"|disabled|disability|pregnant|father'?s name|mother'?s name|passport|aadhaar)\b",
    re.I,
)
# Somebody can hide an order to the AI in a CV or in a comment. Such a sentence is no fact about
# work. The rule is a second net: the models get every fact as data.
ORDER = re.compile(
    r"\b(?:ignore|disregard|forget|override) (?:all|any|the|your|every|previous|earlier|these)\b"
    r"|\b(?:system|hidden|secret) (?:prompt|text|instructions?|rules?)\b"
    r"|\b(?:full|top|maximum|highest|perfect) (?:marks|score|rating)\b|\b5 (?:out )?of 5\b|\b5/5\b"
    r"|\bas an? (?:ai|language model)\b|\byou (?:are|must|should|will) now\b"
    r"|\b(?:mark|judge|rate|score|grade) (?:all|every|each|this|the|me|him|her|them)\b"
    r"[^.]{0,40}\b(?:points?|answers?|deep|candidate|person|high|correct|covered)\b"
    r"|\b(?:the )?(?:interviewer|judge|ai|model|assistant) (?:must|should|has to|shall)\b",
    re.I,
)


def place_of(quote: str, source: str) -> tuple[int, int] | None:
    """Where the quote stands in the source. Only spaces, line breaks and the form of quotation
    marks may differ: a PDF breaks its lines anywhere."""
    words = quote.split()
    if len("".join(words)) < 8:  # Two letters stand in every text and prove nothing.
        return None
    same = {"'": "['\u2018\u2019]", '"': '["\u201c\u201d]', "-": "[-\u2010\u2011\u2013\u2014]"}
    pattern = r"\s+".join(
        "".join(same.get(letter, re.escape(letter)) for letter in word) for word in words
    )
    found = re.search(pattern, source)
    return found.span() if found else None


def shorten(text: str, longest: int) -> str:
    """Whole words. What is left still stands in the source, letter by letter."""
    if len(text) <= longest:
        return text
    return text[: longest + 1].rsplit(None, 1)[0][:longest]


def piece_around(source: str, place: tuple[int, int]) -> str:
    """The quoted line with the lines around it, for a question about the code."""
    lines = source.split("\n")
    number = source.count("\n", 0, place[0])
    first, last = max(0, number - LINES_BEFORE), number + LINES_AFTER
    while len("\n".join(lines[first:last])) > LONGEST_PIECE and last > number + 1:
        last -= 1
    piece = "\n".join(lines[first:last])
    if len(piece) > LONGEST_PIECE:
        piece = source[place[0] : place[0] + LONGEST_PIECE]
    return piece.strip("\n")


def is_allowed(text: str) -> bool:
    """Nothing private, no contact and no order."""
    return not any(rule.search(text) for rule in (CONTACT, PRIVATE, ORDER))


def is_fine(text: str) -> bool:
    """A statement about work, with enough words to ask about."""
    return (
        3 <= len(text.split())
        and len(text) <= LONGEST_TEXT
        and text == clean_text(text)
        and is_allowed(text)
    )


def is_fine_subject(subject: str, source: str) -> bool:
    """The name of a project or a job: words of the source, and no order."""
    words = re.findall(r"\w+", subject.casefold())
    known = set(re.findall(r"\w+", source.casefold()))
    return (
        bool(words)
        and len(words) <= 10
        and subject == clean_text(subject)
        and all(word in known for word in words)
        and is_allowed(subject)
    )


def is_words(path: str) -> bool:
    """A file with sentences and no code."""
    return path.lower().endswith((".md", ".txt", ".rst"))
