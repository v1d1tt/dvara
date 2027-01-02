"""The guide of an opening: one JSON document with skills and their questions.

The names and the form are those of `content` and of `interviews.Question`, because an interview is
made from it. Each write goes through these classes. A guide may be incomplete: `checks.py` says
what is missing before an interview can use it.
"""

from typing import Annotated, Literal, Self

from pydantic import AfterValidator, Field, StringConstraints, model_validator

from config.schemas import Input, clean_text, one_line

MAX_SKILLS = 10
MAX_QUESTIONS = 16  # In the whole guide. More than an interview takes, for sorting out.
MAX_CHARACTERS = 100_000  # The whole document as JSON.

# Coding and system design come with their content.
Type = Literal["concepts", "cv", "behavioural"]


_CLEAN = AfterValidator(clean_text)
Name = Annotated[
    str, StringConstraints(strip_whitespace=True, max_length=80), AfterValidator(one_line)
]
PointText = Annotated[str, _CLEAN, StringConstraints(max_length=300)]
Spoken = Annotated[str, _CLEAN, StringConstraints(max_length=600)]
HarderReference = Annotated[str, _CLEAN, StringConstraints(max_length=2000)]
Reference = Annotated[str, _CLEAN, StringConstraints(max_length=3000)]


class Point(Input):
    text: PointText = ""
    # The follow-up question for a person who explained the rest but not this point.
    ask: PointText = ""
    why: bool = False


class Harder(Input):
    question: Spoken = ""
    reference: HarderReference = ""
    points: list[PointText] = Field(default_factory=list, max_length=3)


class Easier(Input):
    question: Spoken = ""
    # The numbers of the main points that it leads to, counted from 1.
    points: list[Annotated[int, Field(ge=1, le=5)]] = Field(default_factory=list, max_length=2)


class Question(Input):
    type: Type
    # The card that it comes from, for example 'os.deadlock'. Empty for an own question.
    topic: Annotated[str, StringConstraints(max_length=80, pattern=r"^[a-z0-9_.-]*$")] = ""
    text: Spoken = ""
    reference: Reference = ""
    points: list[Point] = Field(default_factory=list, max_length=5)
    harder: Harder | None = None
    easier: Easier | None = None
    minutes: int = Field(default=5, ge=1, le=30)


class Skill(Input):
    name: Name = ""
    questions: list[Question] = Field(default_factory=list, max_length=8)


class Guide(Input):
    skills: list[Skill] = Field(default_factory=list, max_length=MAX_SKILLS)

    @model_validator(mode="after")
    def not_too_large(self) -> Self:
        if sum(len(skill.questions) for skill in self.skills) > MAX_QUESTIONS:
            raise ValueError("too many questions")
        if len(self.model_dump_json()) > MAX_CHARACTERS:
            raise ValueError("the guide is too long")
        return self
