"""The judge and the writer, when a person tells about their own work (ADR 0003 and 0004)."""

import asyncio
import hashlib
import json

import pytest

from ai import judge, writer
from ai.proof import stands_in
from tests.fake_ai import FakeAI, says

ANSWERED = judge.Answered("Q?", "Ref.", ["p one", "p two"], ["S one.", "S two."])
OWN = judge.Answered("Q?", "Ref.", ["p one", "p two"], ["S one.", "S two."], own_work=True)
ASKED = writer.Asked(
    question="In the Notes app, which part did you build?",
    reference="Explains the own part.",
    explained=["Names the own part."],
    missing=["Gives one reason for the choice."],
    talk=[("In the Notes app, which part did you build?", "I built the search with Postgres.")],
    own_work=True,
)
SKILL = writer.Skill("Own part", 3, [ASKED])


def digest(*texts: str) -> str:
    return hashlib.sha256("\n".join(texts).encode()).hexdigest()[:16]


def test_the_words_for_concepts_are_those_that_were_tested() -> None:
    """With 120 answers for the judge (ADR 0003) and 30 reports for the writer (ADR 0004). A
    changed word needs the test again. Then change the number here."""
    body, text = json.dumps(judge.gemini_body(ANSWERED)), judge.text_prompt(ANSWERED)
    assert digest(ANSWERED.wording.system, body, text) == "d9313014908f9aae"
    concept = writer.Asked("Q?", "Ref.", ["p"], ["m"], [("Q?", "ans")], True, "bad")
    report = writer.prompt(writer.Skill("DB", 3, [concept]))
    assert digest(writer.SYSTEM, report) == "49bbd1731928fca3"


def test_the_judge_takes_the_own_story_as_true() -> None:
    for text in (json.dumps(judge.gemini_body(OWN)), judge.text_prompt(OWN)):
        assert "is never wrong" in text
        assert "Reference answer (trusted)" not in text
        assert "technically wrong" not in text
    assert "their project, their team and their results as true" in OWN.wording.system
    assert "level" not in judge.gemini_body(OWN)["questions"]


def write(ai: FakeAI, better: str) -> str:
    reply = {
        "reason": "You named your own part and gave no reason for it.",
        "better_answer_1": better,
        "next_step": "Write down two reasons for your choice today.",
    }
    ai.plays["writer"] = [says(json.dumps(reply))]
    return asyncio.run(writer.write(SKILL)).better_answers[0]


GOOD = "I built the search of the Notes app with Postgres, and I did this part alone at first."


def test_the_writer_gets_the_rules_for_own_work(ai: FakeAI) -> None:
    write(ai, f"{GOOD} I chose it because [say your reason here].")
    system, prompt = (message["content"] for message in ai.calls[0][1]["messages"])
    assert "Never make up an event" in system
    assert "Take every fact from the reference answer" not in system
    assert "What a good answer explains:" in prompt


def test_a_gap_stays_a_gap(ai: FakeAI) -> None:
    better = f"{GOOD} I chose it because [say here why. Was it faster?], and it worked."
    assert write(ai, better) == better.replace("why. Was it faster?]", "why Was it faster]")


@pytest.mark.parametrize(
    "made_up",
    [
        "It made the search 40% faster for everybody.",
        "I also compared it with Elasticsearch before.",
        "My team at Google liked it a lot.",
    ],
)
def test_a_made_up_number_or_name_never_reaches_the_report(ai: FakeAI, made_up: str) -> None:
    better = write(ai, f"{GOOD} {made_up}")
    assert made_up not in better
    # A point is missing, so the text may not look complete.
    place = "[Add this from your own work: gives one reason for the choice]"
    assert better == f"{GOOD} {place}"


def test_numbers_and_names_must_stand_in_the_source() -> None:
    source = "Built a search with Postgres for 1,200 users in 2026."
    for fine in ("It has 1200 users", "I think I've used postgres", "Then Postgres. It works"):
        assert stands_in(fine, source), fine
    for bad in ("It has 120 users", "It uses MySQL", "We used Redis", "It took 26 days"):
        assert not stands_in(bad, source), bad
