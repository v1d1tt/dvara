"""What somebody with an invite link can do. They have no account: the token in the link is the
only key, and after the consent a cookie opens the one interview.

A link that is wrong, stopped, over or used gives the same answer each time, without a name.
"""

from dataclasses import dataclass
from uuid import UUID

from django.db import transaction
from django.utils import timezone

from config.access import token_hash
from config.problems import Problem
from hiring import checks, consent
from hiring.guide import Guide
from hiring.invites import interview_of, questions_of
from hiring.models import Invite, Opening
from interviews import steps
from interviews.models import Interview


@dataclass(frozen=True)
class Opened:
    invite: Invite
    interview: Interview | None
    # The secret for the cookie of this browser. Empty: the browser has the right one.
    cookie: str = ""

    @property
    def opening(self) -> Opening:
        return self.invite.candidate.opening


def _invite(token: str) -> Invite | None:
    """Under the lock of its team, so no member and no other device changes it now."""
    found = Invite.objects.select_related("candidate__opening__team")
    hashed = token_hash(token)
    invite = found.filter(token_hash=hashed).first()
    if invite is None:
        return None
    steps.lock_team(invite.candidate.opening.team_id)
    return found.filter(token_hash=hashed).first()


def _find(token: str, here: Interview | None) -> tuple[Invite, Interview | None]:
    """`here` is the interview that the cookie of this browser opens. Only this browser still sees
    the last page when its interview is finished."""
    invite = _invite(token)
    if invite is None or invite.stopped_at:
        raise Problem(404, "link_closed")
    interview = interview_of(invite)
    is_here = interview is not None and here is not None and here.id == interview.id
    if interview and interview.state in Interview.OVER:
        if is_here and interview.end_reason != "end_date":
            return invite, interview
        raise Problem(404, "link_closed")
    if invite.ends_at <= timezone.now():
        raise Problem(404, "link_closed")
    return invite, interview


def _with_cookie(invite: Invite, interview: Interview, here: Interview | None) -> Opened:
    """The newest browser gets the interview, and the one before loses it."""
    if here and here.id == interview.id:
        return Opened(invite, interview)
    return Opened(invite, interview, steps.new_cookie(interview.id))


@transaction.atomic
def open_link(token: str, here: Interview | None) -> Opened:
    invite, interview = _find(token, here)
    if invite.opened_at is None:
        invite.opened_at = timezone.now()
        invite.save(update_fields=["opened_at"])
    return _with_cookie(invite, interview, here) if interview else Opened(invite, None)


@transaction.atomic
def say_yes(token: str, name: str, version: str, here: Interview | None) -> Opened:
    """Saves the consent and makes the interview. Nothing about the person is saved before. A
    second yes, also from another device at the same moment, finds the first interview."""
    invite, interview = _find(token, here)
    if interview:
        return _with_cookie(invite, interview, here)
    if version != consent.VERSION:
        raise Problem(409, "consent_changed")
    now = timezone.now()
    invite.opened_at = invite.opened_at or now
    invite.name, invite.consent_version, invite.consented_at = name, version, now
    invite.save()
    guide = Guide.model_validate(invite.candidate.opening.guide)
    interview, cookie = steps.create_for_team(
        invite.candidate.opening_id,
        questions_of(guide),
        checks.minutes(guide),
        invite_id=invite.id,
        extra_time=invite.extra_time,
        ends_at=invite.ends_at,
    )
    return Opened(invite, interview, cookie)


@transaction.atomic
def say_no(token: str) -> None:
    """At any time, also after the interview and after the last day. All that this person gave
    goes away in this one step, from every attempt: rows, scores, and the thread of LangGraph (a
    trigger in the database). Only the label and the day stay. An unknown token changes nothing
    and gets the same answer, so a second click is fine."""
    invite = _invite(token)
    if invite is None:
        return
    candidate = invite.candidate
    mine = Interview.objects.filter(invite__candidate=candidate)
    for interview_id in list(mine.values_list("id", flat=True)):
        steps.delete(interview_id)
    candidate.invites.all().delete()
    candidate.declined_on = timezone.now().date()
    candidate.save(update_fields=["declined_on"])


@transaction.atomic
def save_cv(interview_id: UUID, text: str) -> None:
    """Before the start. Empty: the candidate takes it back."""
    steps.lock_team_of(interview_id)
    invite = Invite.objects.filter(interview=interview_id, interview__state="ready").first()
    if invite is None:
        raise Problem(409, "too_late")
    invite.cv_text = text
    invite.save(update_fields=["cv_text"])
