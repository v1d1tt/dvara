"""The routes of a candidate. Each body holds the token of the link, so it is in no address and in
no log. After the consent the cookie of the interview opens the routes of `interviews/api.py`."""

from datetime import datetime, timedelta
from typing import Annotated, Literal
from uuid import UUID

from django.conf import settings
from django.http import HttpRequest, HttpResponse
from django.utils import timezone
from ninja import Router, Schema, Status
from pydantic import AfterValidator, StringConstraints

from config.access import HolderRequest, candidate, everybody, few, interview_of_cookie, write
from config.schemas import Input, Name, clean_text
from hiring import candidate as steps
from hiring import checks, consent
from hiring.guide import Guide
from hiring.models import Invite
from interviews import rules

router = Router(tags=["candidate"])

# 43 signs hold the 256 random bits.
Token = Annotated[str, StringConstraints(min_length=1, max_length=100)]
CvText = Annotated[str, StringConstraints(max_length=20_000), AfterValidator(clean_text)]


class LinkIn(Input):
    token: Token


class ConsentIn(Input):
    token: Token
    name: Name
    version: Annotated[str, StringConstraints(max_length=10)]
    # The tick. Without it there is no consent. The choice of the camera comes with slice 15.
    agree: Literal[True]


class CandidateCv(Input):
    text: CvText


class LinkOut(Schema):
    """What the candidate reads before the interview. No reference, no point and no question."""

    team_name: str
    title: str
    skills: list[str]
    questions: int
    minutes: int
    # One answer uses at most this much of the time.
    minutes_for_an_answer: float
    contact_line: str
    next_steps: str
    ends_at: datetime
    # If some question is about the CV.
    asks_about_cv: bool
    has_cv: bool
    consent: consent.Consent
    # From the consent on.
    interview: UUID | None


def describe(opened: steps.Opened) -> LinkOut:
    opening, invite = opened.opening, opened.invite
    guide = Guide.model_validate(opening.guide)
    questions = [one for skill in guide.skills for one in skill.questions]
    extra = invite.extra_time
    return LinkOut(
        team_name=opening.team.name,
        title=opening.title,
        skills=[skill.name for skill in guide.skills],
        questions=len(questions),
        minutes=rules.longer(checks.minutes(guide) * 60, extra) // 60,
        minutes_for_an_answer=rules.longer(rules.MAX_SECONDS_FOR_A_TURN, extra) / 60,
        contact_line=opening.contact_line,
        next_steps=opening.next_steps,
        ends_at=invite.ends_at,
        asks_about_cv=any(one.type == "cv" for one in questions),
        has_cv=invite.cv_text != "",
        consent=consent.text(),
        interview=opened.interview.id if opened.interview else None,
    )


def _remember(response: HttpResponse, cookie: str, invite: Invite) -> None:
    left = invite.ends_at - timezone.now() + timedelta(days=1)
    response.set_cookie(
        settings.INTERVIEW_COOKIE_NAME,
        cookie,
        max_age=int(left.total_seconds()),
        secure=settings.LIVE,
        httponly=True,
        samesite="Lax",
    )


@router.post("/open", auth=few(everybody), response=LinkOut)
def open_link(request: HttpRequest, body: LinkIn, response: HttpResponse) -> LinkOut:
    opened = steps.open_link(body.token, interview_of_cookie(request))
    if opened.cookie:
        _remember(response, opened.cookie, opened.invite)
    return describe(opened)


@router.post("/consent", auth=few(everybody), response=LinkOut)
def say_yes(request: HttpRequest, body: ConsentIn, response: HttpResponse) -> LinkOut:
    here = interview_of_cookie(request)
    opened = steps.say_yes(body.token, body.name, body.version, here)
    if opened.cookie:
        _remember(response, opened.cookie, opened.invite)
    return describe(opened)


@router.post("/decline", auth=few(everybody), response={204: None})
def say_no(request: HttpRequest, body: LinkIn, response: HttpResponse) -> Status[None]:
    steps.say_no(body.token)
    return Status(204, None)


@router.put("/cv", auth=write(candidate), response={204: None})
def save_cv(request: HolderRequest, body: CandidateCv) -> Status[None]:
    steps.save_cv(request.auth.id, body.text)
    return Status(204, None)
