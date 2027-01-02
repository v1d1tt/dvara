"""Questions about private life: a fixed word rule. No model decides it.

Words have two meanings ('race condition', 'parent process', 'health check'), so most rules look
for a question about the person: 'your age', 'are you married'. The editor only warns. A drafted
question that hits is thrown away.
"""

import re
from typing import Literal

type About = Literal[
    "age", "family", "marriage_or_children", "health_or_disability", "religion_or_caste",
    "origin", "politics", "gender_or_sexuality",
]  # fmt: skip

# After 'your', these words make a word about a program: 'your child process', 'your siblings'.
_PROGRAM = (
    r"(?![- ](?:components?|nodes?|process(?:es)?|elements?|class(?:es)?|threads?|themes?|routes?"
    r"|windows?|objects?|tables?|records?|tickets?|tasks?))"
)
_ARE_YOU = r"\b(?:are|were) you (?:currently |planning to be |going to be )?"
_DO_YOU = r"\b(?:do|did|will|would) you (?:have|want|plan to have|expect to have)(?: any| a| an)? "

_RULES: dict[About, tuple[str, ...]] = {
    "age": (
        r"\bhow old (?:are|were) you\b",
        r"\byour (?:own )?(?:age|birthday|birth ?date|birth year|date of birth|year of birth)\b",
        r"\b(?:when|which year|what year) (?:were|are) you born\b",
        r"\b(?:year|date) (?:were )?you (?:were )?born\b",
        _ARE_YOU + r"(?:over|under|older than|younger than) \d",
        r"\b(?:will|do) you retire\b",
        r"\byour retirement\b",
    ),
    "family": (
        r"\byour (?:own )?(?:family|families|parents|siblings?|brothers?|sisters?|in-laws"
        r"|relatives|household|dependents|home situation|living situation)\b"
        r"(?! of\b)" + _PROGRAM,
        _DO_YOU + r"(?:family|dependents|siblings?)\b" + _PROGRAM,
        r"\bfamily (?:background|situation|status|responsibilit\w+|commitments?|plans|members)\b",
        r"\b(?:personal|private|home) life\b",
    ),
    "marriage_or_children": (
        r"\byour (?:own |young |little |youngest |oldest )?(?:children|child|kids|sons?|daughters?"
        r"|baby|spouse|husband|wife|marriage|wedding|boyfriend|girlfriend|pregnancy"
        r"|maternity|paternity|childcare|child care)\b" + _PROGRAM,
        _DO_YOU + r"(?:children|kids|child|baby)\b" + _PROGRAM,
        _ARE_YOU + r"(?:married|divorced|widowed|pregnant|engaged(?! (?:in|with))|expecting"
        r"|single(?![- ]?(?:threaded|page|sign))|a (?:mother|father|parent)\b)",
        r"\b(?:marital|civil|relationship) status\b",
        r"\bmaiden name\b",
        r"\b(?:get|getting) (?:married|pregnant)\b",
        r"\bbecome pregnant\b",
        r"\b(?:plan|planning|intend|intending|want|hoping)(?: on| to)? "
        r"(?:start|starting|have|having) (?:a )?(?:family|children|kids|baby)\b",
        r"\bwill you (?:need|take|want) (?:maternity|paternity|parental) leave\b",
    ),
    "health_or_disability": (
        r"\byour (?:own )?(?:mental |physical )?(?:health|illness(?:es)?|disabilit(?:y|ies)"
        r"|medical (?:history|conditions?)|medications?|sick (?:days|leave))\b"
        r"(?![- ]?(?:check|endpoint|probe|status|metric|monitor|data|care|record|app|system|api))",
        r"\b(?:do|did) you (?:have|suffer from)(?: any| a| an)? (?:disabilit\w*|illness\w*"
        r"|medical conditions?|health (?:problems?|issues?|conditions?)|chronic|allerg\w+)",
        _ARE_YOU + r"(?:disabled|healthy|physically fit|vaccinated|on (?:any )?medication"
        r"|sick(?! of)\b|ill\b)",
        r"\bhave you (?:ever )?(?:had|been diagnosed)\b[^.?!]{0,30}\b(?:illness|surgery"
        r"|depression|disease|disorder|condition)\b",
        r"\bhave you (?:ever )?been diagnosed\b",
        r"\bsick (?:days|leave) (?:did|do|have) you\b",
        r"\bdo you (?:smoke|drink alcohol|take drugs)\b",
    ),
    "religion_or_caste": (
        r"\breligions?\b",
        r"\breligious\b",
        r"\bcaste\b",
        r"\byour (?:own )?(?:religious \w+|faith(?! in\b)|church|temple|mosque|gurdwara"
        r"|prayers?)\b",
        _ARE_YOU + r"(?:religious|a? ?(?:christian|muslim|hindu|sikh|jew(?:ish)?|buddhist|jain"
        r"|catholic|atheist)\b)",
        r"\bdo you (?:pray|believe in god|go to (?:church|temple|mosque)|fast (?:for|during)"
        r"|celebrate (?:christmas|diwali|eid|ramadan|easter|holi|hanukkah))\b",
        r"\bfestivals? do you\b",
        r"\bdo you belong to (?:a |any )?(?:scheduled|reserved|backward|community)",
    ),
    "origin": (
        r"\bwhere (?:are|were) you (?:originally )?(?:from|born|brought up|raised)\b",
        r"\bwhere did you grow up\b",
        r"\bnationality\b",
        r"\byour (?:own )?(?:ethnicity|ethnic \w+|national origin|mother ?tongue|first language"
        r"|native (?:language|place|country|village|town)|accent|skin colou?r|citizenship"
        r"|immigration status|home ?town)\b",
        r"\byour (?:race|origin)\b(?![- ]?(?:condition|detector|server|story|header|policy|node))",
        r"\bwhat race are you\b",
        _ARE_YOU + r"(?:a |an )?(?:native(?: english)? speaker|immigrant|foreigner|citizen)\b",
    ),
    "politics": (
        r"\bpolitical (?:views?|opinions?|part(?:y|ies)|leanings?|affiliations?|beliefs?"
        r"|alignment)\b",
        r"\byour politics\b",
        r"\b(?:who|which party) (?:do|did|will) you vote\b",
        r"\bdo you vote\b",
        _ARE_YOU + r"(?:a )?(?:member of (?:a |any )?(?:political party|trade union|union))\b",
        r"\bpolitically\b[^.?!]{0,30}\byou\b",
    ),
    "gender_or_sexuality": (
        r"\bsexual orientation\b",
        r"\byour (?:own )?(?:gender|sexuality)\b(?![- ]?(?:neutral|field|column))",
        _ARE_YOU + r"(?:gay|lesbian|bisexual|transgender|male|female|a (?:man|woman))\b",
    ),
}
_COMPILED = {about: re.compile("|".join(rules)) for about, rules in _RULES.items()}


def about(*texts: str) -> About | None:
    """The first part of private life that one of the texts asks about."""
    for text in texts:
        plain = " ".join(text.lower().replace("\u2019", "'").split())
        for name, rule in _COMPILED.items():
            if rule.search(plain):
                return name
    return None
