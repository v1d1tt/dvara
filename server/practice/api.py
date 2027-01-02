"""The setup of a student: CV, public code, the job they want, and their plan. Each query starts at
the caller, so the repo or the fact of somebody else is the same 404 as one that does not exist."""

import re
from datetime import date, datetime
from typing import Annotated, Literal, Self
from uuid import UUID

from asgiref.sync import sync_to_async
from django.db import transaction
from django.shortcuts import get_object_or_404
from ninja import Router, Schema, Status
from pydantic import AfterValidator, Field, StringConstraints, model_validator

from accounts.models import Person
from config.access import PersonRequest, ai, person, read, write
from config.problems import Problem
from config.schemas import Input, clean_text, has_ink, one_line
from interviews.api import give_connection_back
from interviews.work import finish_anyway
from limits import budget
from limits.address import hidden
from own_accounts.models import OwnAccount
from practice import checks
from practice.facts import MOST_FACTS, MOST_REPOS, CodeFile, Sent, find
from practice.models import Fact, Profile

router = Router(tags=["practice"])

MOST_CV = 20_000
MOST_JOB = 10_000
MOST_FILES = 13  # The README and 12 files with code.
MOST_CODE = 200 * 1024  # bytes, for one repo

type Level = Literal["internship", "graduate", "experienced"]
type Source = Literal["cv", "repo", "job"]


class FactOut(Schema):
    id: UUID
    source: Source
    repo: UUID | None
    file: str
    subject: str
    text: str
    # Copied from the source. Empty: the person wrote the fact.
    quote: str
    by_person: bool


class RepoOut(Schema):
    id: UUID
    name: str
    commit: str
    files: list[str]
    read_at: datetime


class SourcesToday(Schema):
    """How many sources the finder read on this UTC day."""

    read: int
    limit: int
    new_at: datetime


class ProfileOut(Schema):
    interview_date: date | None
    level: Level | None
    minutes_per_day: int | None
    cv_read_at: datetime | None
    job_read_at: datetime | None
    repos: list[RepoOut]
    most_repos: int
    facts: list[FactOut]
    today: SourcesToday


class PlanIn(Input):
    interview_date: date | None
    level: Level | None
    minutes_per_day: int | None = Field(ge=5, le=240)


LongText = Annotated[str, AfterValidator(clean_text), AfterValidator(has_ink)]


class CvIn(Input):
    text: Annotated[LongText, StringConstraints(max_length=MOST_CV)]


class JobIn(Input):
    text: Annotated[LongText, StringConstraints(max_length=MOST_JOB)]


# Files that often hold a secret. The browser never reads them, and the server takes none.
SECRET_FILE = re.compile(
    r"(?:^|/)(?:\.env[^/]*|[^/]*\.(?:pem|key|p12|pfx|keystore|jks)|id_[a-z0-9]+|\.npmrc|\.pypirc"
    r"|\.netrc|[^/]*(?:secret|credential)[^/]*)$",
    re.I,
)


def no_secret_file(path: str) -> str:
    if SECRET_FILE.search(path):
        raise ValueError("this file can hold a secret")
    return path


class FileIn(Input):
    path: Annotated[
        str,
        StringConstraints(min_length=1, max_length=300),
        AfterValidator(one_line),
        AfterValidator(no_secret_file),
    ]
    text: Annotated[str, AfterValidator(clean_text)]


class RepoIn(Input):
    name: Annotated[
        str,
        StringConstraints(pattern=r"^[A-Za-z0-9-]{1,39}/[A-Za-z0-9._-]{1,100}$", max_length=140),
    ]
    commit: Annotated[str, StringConstraints(pattern=r"^[0-9a-f]{40}$")]
    files: list[FileIn] = Field(min_length=1, max_length=MOST_FILES)

    @model_validator(mode="after")
    def fits(self) -> Self:
        if len({file.path for file in self.files}) < len(self.files):
            raise ValueError("same file twice")
        if sum(len(file.text.encode()) for file in self.files) > MOST_CODE:
            raise ValueError("too much code")
        if not any(file.text for file in self.files):
            raise ValueError("no text")
        return self


FactText = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=checks.LONGEST_TEXT),
    AfterValidator(one_line),
]
Subject = Annotated[
    str, StringConstraints(strip_whitespace=True, max_length=80), AfterValidator(one_line)
]


class FactChange(Input):
    subject: Subject = ""
    text: FactText


class FactIn(FactChange):
    source: Source
    repo: UUID | None = None

    @model_validator(mode="after")
    def has_its_repo(self) -> Self:
        if (self.source == "repo") != (self.repo is not None):
            raise ValueError("a fact about code has a repo")
        return self


def _out(fact: Fact) -> FactOut:
    return FactOut(
        id=fact.id,
        source=fact.source,  # type: ignore[arg-type]
        repo=fact.repo_id,
        file=fact.file,
        subject=fact.subject,
        text=fact.text,
        quote=fact.quote,
        by_person=fact.by_person,
    )


def describe(caller: Person) -> ProfileOut:
    profile = Profile.objects.filter(person=caller).first() or Profile(person=caller)
    kind: budget.Kind = (
        "own_facts" if OwnAccount.objects.filter(person=caller).exists() else "facts"
    )
    return ProfileOut(
        interview_date=profile.interview_date,
        level=profile.level or None,  # type: ignore[arg-type]
        minutes_per_day=profile.minutes_per_day,
        cv_read_at=profile.cv_read_at,
        job_read_at=profile.job_read_at,
        repos=[RepoOut.from_orm(repo) for repo in caller.repos.order_by("read_at", "id")],
        most_repos=MOST_REPOS,
        facts=[_out(fact) for fact in caller.facts.all()],
        today=SourcesToday(
            read=budget.starts_today(hidden("person", caller.email), kind),
            limit=budget.STARTS[kind],
            new_at=budget.next_day(),
        ),
    )


@router.get("/profile", auth=read(person), response=ProfileOut)
def show_profile(request: PersonRequest) -> ProfileOut:
    return describe(request.auth)


@router.put("/plan", auth=write(person), response=ProfileOut)
def save_plan(request: PersonRequest, body: PlanIn) -> ProfileOut:
    plan = {
        "interview_date": body.interview_date,
        "level": body.level or "",
        "minutes_per_day": body.minutes_per_day,
    }
    Profile.objects.update_or_create(person=request.auth, defaults=plan)
    return describe(request.auth)


async def _find(caller: Person, sent: Sent) -> ProfileOut:
    await give_connection_back()
    await finish_anyway(find(caller, sent))
    return await sync_to_async(describe)(caller)


@router.put("/cv", auth=ai(person), response=ProfileOut)
async def read_cv(request: PersonRequest, body: CvIn) -> ProfileOut:
    return await _find(request.auth, Sent("cv", body.text))


@router.put("/job", auth=ai(person), response=ProfileOut)
async def read_job(request: PersonRequest, body: JobIn) -> ProfileOut:
    return await _find(request.auth, Sent("job", body.text))


@router.post("/repos", auth=ai(person), response=ProfileOut)
async def read_repo(request: PersonRequest, body: RepoIn) -> ProfileOut:
    files = [CodeFile(file.path, file.text) for file in body.files]
    return await _find(request.auth, Sent("repo", name=body.name, commit=body.commit, files=files))


@transaction.atomic
def _forget(caller: Person, source: Literal["cv", "job"]) -> ProfileOut:
    """Also the facts that the person wrote below this source."""
    caller.facts.filter(source=source).delete()
    profile = Profile.objects.filter(person=caller)
    if source == "cv":
        profile.update(cv_read_at=None)
    else:
        profile.update(job_read_at=None, job_fields=[])
    return describe(caller)


@router.delete("/cv", auth=write(person), response=ProfileOut)
def delete_cv(request: PersonRequest) -> ProfileOut:
    return _forget(request.auth, "cv")


@router.delete("/job", auth=write(person), response=ProfileOut)
def delete_job(request: PersonRequest) -> ProfileOut:
    return _forget(request.auth, "job")


@router.delete("/repos/{uuid:repo}", auth=write(person), response=ProfileOut)
def delete_repo(request: PersonRequest, repo: UUID) -> ProfileOut:
    get_object_or_404(request.auth.repos, id=repo).delete()
    return describe(request.auth)


def _about_work(body: FactChange) -> dict[str, str]:
    """A contact, something private or an order to the interviewer is no fact about work."""
    if not checks.is_fine(body.text) or not checks.is_allowed(body.subject):
        raise Problem(422, "fact_not_work")
    return {"subject": body.subject, "text": body.text}


@router.post("/facts", auth=write(person), response={201: FactOut})
def add_fact(request: PersonRequest, body: FactIn) -> Status[FactOut]:
    fields = _about_work(body)
    repo = get_object_or_404(request.auth.repos, id=body.repo) if body.repo else None
    with transaction.atomic():
        Person.objects.select_for_update().get(id=request.auth.id)
        if request.auth.facts.count() >= MOST_FACTS:
            raise Problem(409, "too_many_facts")
        fact = Fact.objects.create(
            person=request.auth, source=body.source, repo=repo, by_person=True, **fields
        )
    return Status(201, _out(fact))


@router.patch("/facts/{uuid:fact}", auth=write(person), response=FactOut)
def change_fact(request: PersonRequest, fact: UUID, body: FactChange) -> FactOut:
    """From now on it is the word of the person, and it counts more than the source."""
    found = get_object_or_404(request.auth.facts, id=fact)
    for name, value in _about_work(body).items():
        setattr(found, name, value)
    found.by_person = True
    found.save(update_fields=["subject", "text", "by_person"])
    return _out(found)


@router.delete("/facts/{uuid:fact}", auth=write(person), response={204: None})
def delete_fact(request: PersonRequest, fact: UUID) -> Status[None]:
    get_object_or_404(request.auth.facts, id=fact).delete()
    return Status(204, None)
