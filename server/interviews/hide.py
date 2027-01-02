"""Takes out who a candidate is, before a model reads an answer: name, email, phone number, links
and college. So nobody gets another score because of a name or a college.

A fixed rule does it, plus the name that the candidate typed. No model helps: it would have to read
the text first. The saved answer stays complete, because the team needs it. The rule looks at the
whole answer, and then each sentence gets its marks. So the numbers of the sentences stay the same,
and a quote is still a copy of the saved answer.

A rule cannot find everything. `tests/test_hide.py` has the texts that it must manage, and a list
of technical sentences that it must leave alone.
"""

import re
from collections.abc import Iterator
from dataclasses import dataclass

from interviews.rules import places

type Span = tuple[int, int, str]

NAME, EMAIL, PHONE, LINK, COLLEGE = "[name]", "[email]", "[phone]", "[link]", "[college]"

# Names that are also words of an answer. Alone they go only where somebody says a name.
ALSO_A_WORD = frozenset(
    "ram dev mark will may grace hope joy art bill rob pat sum max min amber rose dawn faith "
    "april june august ray rich frank jack drew chase grant sunny ruby pearl jasmine iris ivy "
    "lily daisy crystal victor king young long short white black brown green stone wood field "
    "bush cook page case key chip hash tree heap stack queue see lee jay ash sky star angel "
    "prince mani lock node link root".split()
)

_TLD = "com|org|net|io|in|edu|dev|co|ai|me|app|tech|xyz|info"
# With a capital, also 'St.' and 'K.J.'. Any other full stop ends the sentence, and the name too.
_WORD = r"(?:(?:St|Dr|Smt|(?:[A-Z]\.){0,3}[A-Z])\.|[A-Z][\w'&-]*)"
_TITLE = r"[A-Z][a-z]+(?:[-'][A-Z]?[a-z]+)*"
_DIGIT = r"(?:zero|oh|one|two|three|four|five|six|seven|eight|nine|double|triple|\d)"

# The runs have an end, so that no long answer makes a rule slow.
_RULES: tuple[tuple[str, re.Pattern[str]], ...] = (
    (EMAIL, re.compile(r"[\w.+-]{1,64}@[\w-]+(?:\.[\w-]+)+")),
    # As the listener writes a spoken one: 'asha dot rao at gmail dot com'. Not a link, as in 'my
    # code at github.com/asha'.
    (
        EMAIL,
        re.compile(
            r"\b[\w.+-]{1,64}(?:\s+(?:dot|underscore|dash|hyphen)\s+[\w+-]{1,64}){0,5}\s+at\s+(?:the\s+rate\s+"
            rf"(?:of\s+)?)?[\w-]+(?:\s+dot\s+|\.)(?:{_TLD})\b(?:\s+dot\s+in\b)?(?!/)",
            re.I,
        ),
    ),
    (LINK, re.compile(r"\b(?:https?://|www\.)[^\s,;)]*[^\s,;).!?]", re.I)),
    # Small letters only: 'the lock.In this case' has no space after its full stop.
    (
        LINK,
        re.compile(
            r"(?<![\w.@/])(?!(?:self|this|socket|asp|[Ss]ystem|os|sys|std|crates|draw)\.)"
            rf"[\w-]+(?:\.[\w-]+)*\.(?:{_TLD})(?![\w(.-]*\w*\()\b(?:/[^\s,;)]*[^\s,;).!?])?"
        ),
    ),
    (
        LINK,
        re.compile(
            rf"\b[\w-]{{1,64}}(?:\s+dot\s+[\w-]{{1,64}}){{0,5}}\s+dot\s+(?:{_TLD})\b(?:\s+slash\s+[\w-]+)*",
            re.I,
        ),
    ),
    # The name at a site, as 'my GitHub is asha-codes' or 'github/asha'.
    (
        LINK,
        re.compile(
            r"(?:\bmy\s+(?:github|gitlab|linkedin|twitter|instagram|telegram|leetcode|codeforces|"
            r"kaggle)(?:\s+(?:id|handle|username|profile|account|name))?\s*(?:is|:)\s*|"
            r"\b(?:github|gitlab|linkedin|twitter|instagram|telegram|leetcode|codeforces|kaggle)\s*"
            r"[/:]\s*)@?[\w.-]*\w",
            re.I,
        ),
    ),
    (LINK, re.compile(r"\b(?:handle|username|user\s+name)\s+(?:is\s+|:\s*)@?[\w.-]*\w", re.I)),
    # With a country code, or ten digits as an Indian mobile number has them.
    (PHONE, re.compile(r"(?<![\w.,])\+\d(?:[\s().-]{0,2}\d){8,13}(?![\w])")),
    (PHONE, re.compile(r"(?<![\w.,])(?:0|91[\s-]?)?[6-9]\d(?:[\s-]?\d){8}(?!\w|[,.]\d)")),
    (PHONE, re.compile(r"(?<![\w.,])\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}(?!\w)")),
    (
        PHONE,
        re.compile(
            r"\b(?:phone|mobile|whatsapp|contact|cell)(?:\s+(?:number|no\.?))?\s*(?:is\s+|:\s*)?"
            r"\+?\d(?:[\s().-]{0,2}\d){5,13}\b",
            re.I,
        ),
    ),
    (PHONE, re.compile(rf"\b{_DIGIT}(?:[\s,-]+{_DIGIT}){{7,}}\b", re.I)),
    # 'Delhi Technological University', 'College of Engineering, Pune', 'St. Xavier's College'.
    (
        COLLEGE,
        re.compile(
            rf"(?:{_WORD}\s+(?:(?:of|and|&|for)\s+)?){{0,6}}"
            r"\b(?:University|College|Institute|Vidyalaya|Vidyapeeth|Vidyapith|Vishwavidyalaya|"
            r"Polytechnic|Academy|School)\b"
            rf"(?:\s+(?:of|for)\s+{_WORD}(?:\s+(?:(?:and|of|&)\s+)?{_WORD})*)?"
            rf"(?:,?\s+(?:(?:in|at)\s+)?{_TITLE})?"
        ),
    ),
    # The same in small letters, after 'at' or 'from'. 'from my college' names nobody.
    (
        COLLEGE,
        re.compile(
            r"(?:(?<=\bat )|(?<=\bfrom )|(?<=\bAt )|(?<=\bFrom ))"
            r"(?!(?:my|the|our|a|an|any|this|that|first|another|same|some|school|college|"
            r"university)\b)(?:[a-z.']+\s+){1,4}?(?:university|college|institute)\b"
            r"(?:\s+of\s+(?:technology|engineering|science)(?:\s+and\s+\w+)?)?"
        ),
    ),
    # The short names of Indian colleges, with the city.
    (
        COLLEGE,
        re.compile(
            r"\b(?:IIT|IIIT|NIT|BITS|IISER|IISc|IIM|iit|iiit|nit|bits|Iit|Nit|Iiit|Bits)"
            r"(?:[-\s]+(?:[A-Z]{1,3}\b|[A-Z][a-z]+|bombay|delhi|madras|kanpur|kharagpur|roorkee|"
            r"guwahati|hyderabad|trichy|warangal|surathkal|pilani|goa|patna|indore|ropar|jaipur|"
            r"calicut|rourkela|allahabad|bangalore|nagpur|durgapur|bhopal|surat|silchar))"
        ),
    ),
    (
        COLLEGE,
        re.compile(
            r"\b(?:IITB|IITD|IITM|IITK|IITR|IITG|IITH|IITKGP|IIT|IIIT|IISc|NITK|NITT|NITW|NSUT|"
            r"DTU|IGDTUW|IIITD|IIITH|VIT|SRMIST|SRM|COEP|VJTI|RVCE|BMSCE|MSRIT|PESU|PSG\s+Tech|"
            r"KIIT|SASTRA|LPU|NMIMS|IPU|GGSIPU|JNU|BHU|AMU|JNTU|JNTUH|IGNOU|MIT(?!\s+licen[sc]e))"
            rf"\b(?:,?\s+(?:in\s+)?(?:{_TITLE}))?"
        ),
    ),
    # Colleges without such a word: 'I study at Thapar in Patiala'.
    (
        COLLEGE,
        re.compile(
            r"(?:(?<=\bat )|(?<=\bfrom )|(?<=\bAt )|(?<=\bFrom ))(?:"
            r"Thapar|Manipal|Amity|Chitkara|Jadavpur|Loyola|Christ|Symbiosis|Vellore|Jamia|Ashoka|"
            r"Shiv\s+Nadar|Stanford|Harvard|Berkeley|Oxford|Cambridge|Princeton|Caltech|"
            r"Carnegie\s+Mellon|Georgia\s+Tech|St\.?\s+[A-Z][\w']+"
            rf")\b(?:\s+{_TITLE})?(?:,?\s+in\s+{_TITLE})?"
        ),
    ),
    (
        COLLEGE,
        re.compile(
            r"(?:(?<=study at )|(?<=studied at )|(?<=studying at )|(?<=student at )|"
            r"(?<=student of )|(?<=graduated from )|(?<=passed out from )|(?<=pass out from )|"
            r"(?<=degree at )|(?<=degree from )|(?<=alumnus of )|(?<=B.Tech at )|"
            r"(?<=B.Tech from )|(?<=BTech from )|(?<=BTech at ))"
            rf"(?:the\s+)?{_TITLE}(?:\s+{_TITLE})*(?:,?\s+in\s+{_TITLE})?"
        ),
    ),
    # Somebody says a name, also that of a professor or a friend.
    (
        NAME,
        re.compile(
            rf"(?:(?<=name is )|(?<=names is )|(?<=name's )|(?<=[Mm]yself )|(?<=call me )|"
            rf"(?<=called me )|(?<=[Ii] am called )|(?<=known as )){_TITLE}(?:\s+{_WORD}){{0,3}}"
        ),
    ),
    (
        NAME,
        re.compile(
            rf"(?:(?<=\bI am )|(?<=\bI'm )|(?<=\bThis is )|(?<=\bthis is )|(?<=\bHere is ))"
            rf"{_TITLE}\s+{_TITLE}(?=\s*(?:[,.!]|and\b|from\b|here\b|$))"
        ),
    ),
    (
        NAME,
        re.compile(
            r"\b(?:Prof(?:essor)?|Dr|Mr|Mrs|Ms|Shri|Smt)\b\.?\s+(?:[A-Z]\.\s*)*"
            rf"{_TITLE}(?:\s+{_TITLE})?"
        ),
    ),
)


def _of_the_name(name: str) -> Iterator[re.Pattern[str]]:
    """The typed name: all of it, two parts of it next to each other, and each part alone."""
    # Not with \w: it does not know the vowel signs of Indian scripts.
    parts = [part for part in re.split(r"[\s.,]+", name) if re.search(r"[^\W\d_]", part)]
    if not parts:
        return
    any_part = "|".join(sorted((re.escape(part) for part in parts), key=len, reverse=True))
    yield re.compile(rf"(?<!\w)(?:{any_part})(?:[\s.]+(?:{any_part})(?!\w))+", re.I)
    alone = [part for part in parts if len(part) > 2 and part.casefold() not in ALSO_A_WORD]
    if alone:
        yield re.compile(rf"(?<!\w)(?:{'|'.join(map(re.escape, alone))})(?!\w)", re.I)
    # Only the group goes, not the words before it.
    said = r"\b(?:name is|name's|i am|i'm|myself|call me|this is)"
    yield re.compile(rf"{said}\s+({any_part})(?!\w)", re.I)


@dataclass(frozen=True)
class Seen:
    """An answer as the models get it."""

    text: str
    # As many as `rules.sentences` gives for the saved answer.
    sentences: list[str]


def _spans(answer: str, name: str) -> list[Span]:
    """What goes, from left to right. Two that touch are one, with the mark of the first rule."""
    found = [
        (*match.span(match.lastindex or 0), mark)
        for mark, rule in [*_RULES, *((NAME, one) for one in _of_the_name(name))]
        for match in rule.finditer(answer)
        if match.end() > match.start()
    ]
    spans: list[Span] = []
    for start, end, mark in sorted(found, key=lambda span: span[0]):
        if spans and start < spans[-1][1]:
            spans[-1] = (spans[-1][0], max(end, spans[-1][1]), spans[-1][2])
        else:
            spans.append((start, end, mark))
    return spans


def _masked(text: str, offset: int, spans: list[Span]) -> str:
    """A piece of the answer that begins at `offset`, with the marks in it."""
    parts, place = [], offset
    end = offset + len(text)
    for start, stop, mark in spans:
        if stop <= place or start >= end:
            continue
        parts += [text[place - offset : max(start, place) - offset], mark]
        place = min(stop, end)
    return "".join([*parts, text[place - offset :]])


def hide(answer: str, name: str) -> Seen:
    spans = _spans(answer, name)
    pieces = [_masked(answer[start:end], start, spans) for start, end in places(answer)]
    return Seen(_masked(answer, 0, spans), [" ".join(one.split()) for one in pieces])


def as_it_is(answer: str) -> Seen:
    """For practice: the person reads their own report."""
    return Seen(answer, [" ".join(answer[start:end].split()) for start, end in places(answer)])
