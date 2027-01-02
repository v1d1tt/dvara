"""Chooses the main questions of an interview. They are fixed before the first question."""

import random
from collections.abc import Collection, Sequence

from django.db.models import Max, Q

from accounts.models import Person
from content.library import cards, field_of, fields, names, problems
from content.schema import Card
from interviews.models import CodingTask, Interview, Question


def topics_of(chosen_fields: Collection[str]) -> list[str]:
    return [topic for topic in cards() if field_of(topic) in chosen_fields]


def choose(
    topics: Sequence[str],
    last_used: dict[str, int],
    count: int,
    job_fields: Collection[str] = (),
    level: str = "",
) -> list[str]:
    """A topic that the person had comes again only when no other one is left, and then the oldest
    one first. The fields take turns, and those of the job that the person wants begin. In a field,
    the cards of the person's level come first. `last_used`: a higher number means later."""
    new = [topic for topic in topics if topic not in last_used]
    random.shuffle(new)
    if level:
        new.sort(key=lambda topic: cards()[topic].level != level)
    places: dict[str, int] = {}
    turn_of_field: dict[str, int] = {}
    for topic in new:
        places[topic] = turn_of_field.get(field_of(topic), 0)
        turn_of_field[field_of(topic)] = places[topic] + 1
    new.sort(key=lambda topic: (places[topic], field_of(topic) not in job_fields))
    old = sorted((topic for topic in topics if topic in last_used), key=lambda t: last_used[t])
    return [*new, *old][:count]


def choose_skills(type: str, last_used: dict[str, int], count: int) -> dict[str, str]:
    """The topics of a type with the names of their skills, for example `cv.choices`. A short
    interview takes those that the person did not have for the longest time."""
    skills = {f"{type}.{key}": name for key, name in names().skills[type].items()}
    chosen = sorted(skills, key=lambda topic: last_used.get(topic, 0))[:count]
    return {topic: name for topic, name in skills.items() if topic in chosen}


def last_used(person: Person) -> dict[str, int]:
    """The topics that the person was asked, or that wait in an open interview."""
    asked = Question.objects.filter(
        Q(turn__isnull=False) | ~Q(interview__state__in=Interview.OVER),
        interview__person=person,
        interview__opening=None,
        parent=None,
    )
    return dict(asked.values_list("topic").annotate(latest=Max("id")).order_by())


def main_question(interview: Interview, position: int, topic: str) -> Question:
    card: Card = cards()[topic]
    return Question(
        interview=interview,
        position=position,
        topic=topic,
        skill=fields()[field_of(topic)],
        text=card.question,
        reference=card.reference,
        points=[point.model_dump() for point in card.points],
        harder=card.harder.model_dump(),
        easier=card.easier.model_dump(),
    )


CODING = "coding."


def choose_problem(length: str, last_used: dict[str, int], level: str = "") -> str:
    """A problem that the person did not have, and of their level if there is one. When all were
    used, the oldest one."""
    fits = [name for name, problem in problems().items() if problem.text.size == length]
    random.shuffle(fits)
    return min(
        fits,
        key=lambda name: (
            last_used.get(CODING + name, 0),
            bool(level) and problems()[name].text.level != level,
        ),
    )


# The phase gets its fact first: a follow-up about a test result goes before all others.
FACT_OF = {"code": "visible", "test": "hidden"}


def phases_of(interview: Interview, name: str) -> tuple[CodingTask, list[Question]]:
    """A coding problem with its five questions, as copies."""
    problem = problems()[name]
    text = problem.text
    task = CodingTask(
        interview=interview,
        text=text.model_dump(include={"title", "statement", "input", "output", "limits"}),
        tests=[case.model_dump(exclude={"note"}) for case in problem.cases],
        starters=problem.starters,
    )
    questions = []
    for position, (phase, question) in enumerate(names().phases["coding"].items(), 1):
        one = getattr(text.phases, phase)
        points = [point.model_dump() for point in one.points]
        if fact := FACT_OF.get(phase):
            points.insert(0, names().facts[fact].model_dump() | {"fact": fact})
        questions.append(
            Question(
                interview=interview,
                position=position,
                type="coding",
                topic=CODING + name,
                skill=names().skills["coding"][phase],
                phase=phase,
                text=question,
                reference=one.reference,
                points=points,
            )
        )
    return task, questions
