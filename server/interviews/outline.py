"""Chooses the main questions of an interview. They are fixed before the first question."""

import random
from collections.abc import Collection, Sequence

from django.db.models import Max, Q

from accounts.models import Person
from content.library import cards, field_of, fields
from content.schema import Card
from interviews.models import Interview, Question


def topics_of(chosen_fields: Collection[str]) -> list[str]:
    return [topic for topic in cards() if field_of(topic) in chosen_fields]


def choose(topics: Sequence[str], last_used: dict[str, int], count: int) -> list[str]:
    """A topic that the person had comes again only when no other one is left, and then the oldest
    one first. The fields take turns. `last_used`: a higher number means later."""
    new = [topic for topic in topics if topic not in last_used]
    random.shuffle(new)
    places: dict[str, int] = {}
    turn_of_field: dict[str, int] = {}
    for topic in new:
        places[topic] = turn_of_field.get(field_of(topic), 0)
        turn_of_field[field_of(topic)] = places[topic] + 1
    new.sort(key=lambda topic: places[topic])
    old = sorted((topic for topic in topics if topic in last_used), key=lambda t: last_used[t])
    return [*new, *old][:count]


def last_used(person: Person) -> dict[str, int]:
    """The topics that the person was asked, or that wait in an open interview."""
    asked = Question.objects.filter(
        Q(turn__isnull=False) | ~Q(interview__state=Interview.State.FINISHING),
        interview__person=person,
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
