"""Invites, candidates and test runs, for the members of a team."""

from datetime import date, datetime
from typing import Annotated, Literal
from uuid import UUID

from django.db import transaction
from django.db.models import Prefetch
from ninja import Router, Schema
from pydantic import AfterValidator, AwareDatetime, StringConstraints

from config.access import MemberRequest, ai, member_of_invite, member_of_opening, read, write
from config.problems import Problem
from config.schemas import Input, Name, has_ink, one_line
from hiring import invites
from hiring.invites import CandidateState
from hiring.models import Candidate, Invite, Opening
from interviews.models import Turn

of_an_opening = Router(tags=["candidates"])
router = Router(tags=["candidates"])

ExtraTime = Literal[0, 25, 50, 100]
Reason = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=200),
    AfterValidator(one_line),
    AfterValidator(has_ink),
]


class CandidateInviteCreate(Input):
    key: UUID
    label: Name
    ends_at: AwareDatetime
    extra_time: ExtraTime = 0


class AttemptCreate(Input):
    key: UUID
    reason: Reason
    ends_at: AwareDatetime
    extra_time: ExtraTime = 0


class InviteChange(Input):
    ends_at: AwareDatetime | None = None
    stop: Literal[True] | None = None


class NewLink(Schema):
    """The only answer that holds the token. The database has its hash, so nobody can see the link
    a second time."""

    invite: UUID
    token: str
    ends_at: datetime


class AttemptOut(Schema):
    invite: UUID
    attempt: int
    reason: str
    state: CandidateState
    extra_time: int
    created_at: datetime
    opened_at: datetime | None
    ends_at: datetime


class CandidateOut(Schema):
    id: UUID
    label: str
    # Of the newest attempt.
    state: CandidateState
    declined_on: date | None
    # The newest one first. Empty after a decline.
    attempts: list[AttemptOut]


class TestRunIn(Input):
    key: UUID


class TestRunOut(Schema):
    interview: UUID


# The state needs no answer, so the database gives none.
INVITES = (
    "invites__interview",
    Prefetch("invites__interview__turns", Turn.objects.only("interview", "answered_at")),
)


def describe(candidate: Candidate) -> CandidateOut:
    newest_first = sorted(candidate.invites.all(), key=lambda one: -one.attempt)
    attempts = [
        AttemptOut(
            invite=one.id,
            attempt=one.attempt,
            reason=one.reason,
            state=invites.state_of(one),
            extra_time=one.extra_time,
            created_at=one.created_at,
            opened_at=one.opened_at,
            ends_at=one.ends_at,
        )
        for one in newest_first
    ]
    return CandidateOut(
        id=candidate.id,
        label=candidate.label,
        state="declined" if candidate.declined_on else attempts[0].state,
        declined_on=candidate.declined_on,
        attempts=attempts,
    )


@of_an_opening.get(
    "/{uuid:opening}/candidates", auth=read(member_of_opening), response=list[CandidateOut]
)
def list_candidates(request: MemberRequest, opening: UUID) -> list[CandidateOut]:
    """Where each candidate is. No answer and no name that the candidate typed."""
    found = Candidate.objects.filter(opening_id=opening).order_by("-created_at", "id")
    return [describe(one) for one in found.prefetch_related(*INVITES)]


@of_an_opening.post("/{uuid:opening}/invites", auth=write(member_of_opening), response=NewLink)
def create_invite(request: MemberRequest, opening: UUID, body: CandidateInviteCreate) -> NewLink:
    with transaction.atomic():
        member_of_opening.locked(request)
        mine = Opening.objects.select_for_update().filter(id=opening).first()
        if mine is None:
            raise Problem(404, "not_found")
        made, token = invites.invite(mine, body.key, body.label, body.ends_at, body.extra_time)
    return NewLink(invite=made.id, token=token, ends_at=made.ends_at)


@router.patch("/{uuid:invite}", auth=write(member_of_invite), response=CandidateOut)
def change_invite(request: MemberRequest, invite: UUID, change: InviteChange) -> CandidateOut:
    with transaction.atomic():
        member_of_invite.locked(request)
        mine = Invite.objects.select_related("candidate").filter(id=invite).first()
        if mine is None:
            raise Problem(404, "not_found")
        if change.ends_at:
            invites.move_end(mine, change.ends_at)
        if change.stop:
            invites.stop(mine)
    return describe(Candidate.objects.get(id=mine.candidate_id))


@router.post("/{uuid:invite}/attempts", auth=write(member_of_invite), response=NewLink)
def create_attempt(request: MemberRequest, invite: UUID, body: AttemptCreate) -> NewLink:
    with transaction.atomic():
        member_of_invite.locked(request)
        made, token = invites.one_more_attempt(
            invite, body.key, body.reason, body.ends_at, body.extra_time
        )
    return NewLink(invite=made.id, token=token, ends_at=made.ends_at)


@of_an_opening.post("/{uuid:opening}/test-runs", auth=ai(member_of_opening), response=TestRunOut)
def start_test_run(request: MemberRequest, opening: UUID, body: TestRunIn) -> TestRunOut:
    made = invites.start_test_run(opening, request.auth.person, body.key)
    return TestRunOut(interview=made.id)
