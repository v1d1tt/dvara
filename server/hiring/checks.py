"""What a guide still needs before an interview can use it, and which questions ask about private
life. Both are worked out from the guide each time. Nothing of them is saved."""

from typing import Literal

from ninja import Schema

from hiring.guide import Guide, Question
from hiring.private_life import About, about

MAIN_QUESTIONS = 8
MINUTES = 60

type Missing = Literal[
    "no_skill",
    "skill_name",
    "skill_question",
    "question_text",
    "reference",
    "few_points",
    "point_text",
    "no_why",
    "harder",
    "easier",
    "many_questions",
    "long",
]


class Gap(Schema):
    code: Missing
    # Places in the guide, from 0. None: it is about the whole guide, or the whole skill.
    skill: int | None = None
    question: int | None = None


class Warning(Schema):
    about: About
    skill: int
    question: int | None = None


def _of_question(question: Question) -> list[Missing]:
    found: list[Missing] = []
    if not question.text:
        found.append("question_text")
    if not question.reference:
        found.append("reference")
    if len(question.points) < 3:
        found.append("few_points")
    if any(not point.text or not point.ask for point in question.points):
        found.append("point_text")
    if question.points and not any(point.why for point in question.points):
        found.append("no_why")
    harder, easier = question.harder, question.easier
    if harder and not (harder.question and harder.reference and len(harder.points) >= 2):
        found.append("harder")
    elif harder and not all(harder.points):
        found.append("harder")
    numbers = easier.points if easier else []
    if easier and not (
        easier.question and numbers and all(n <= len(question.points) for n in numbers)
    ):
        found.append("easier")
    return found


def missing(guide: Guide) -> list[Gap]:
    """Empty: the guide is ready."""
    if not guide.skills:
        return [Gap(code="no_skill")]
    found: list[Gap] = []
    for s, skill in enumerate(guide.skills):
        if not skill.name:
            found.append(Gap(code="skill_name", skill=s))
        if not skill.questions:
            found.append(Gap(code="skill_question", skill=s))
        for q, question in enumerate(skill.questions):
            found += [Gap(code=code, skill=s, question=q) for code in _of_question(question)]
    if sum(len(skill.questions) for skill in guide.skills) > MAIN_QUESTIONS:
        found.append(Gap(code="many_questions"))
    if minutes(guide) > MINUTES:
        found.append(Gap(code="long"))
    return found


def minutes(guide: Guide) -> int:
    return sum(question.minutes for skill in guide.skills for question in skill.questions)


def texts_of(question: Question) -> list[str]:
    """All that an interview says or judges by."""
    found = [question.text, question.reference]
    found += [text for point in question.points for text in (point.text, point.ask)]
    if question.harder:
        found += [question.harder.question, question.harder.reference, *question.harder.points]
    if question.easier:
        found.append(question.easier.question)
    return found


def warnings(guide: Guide) -> list[Warning]:
    found: list[Warning] = []
    for s, skill in enumerate(guide.skills):
        if part := about(skill.name):
            found.append(Warning(about=part, skill=s))
        for q, question in enumerate(skill.questions):
            if part := about(*texts_of(question)):
                found.append(Warning(about=part, skill=s, question=q))
    return found
