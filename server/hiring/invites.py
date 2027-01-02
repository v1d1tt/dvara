"""Candidates and their invites, as the members of a team change and see them.

Each write runs under the lock of the team (`TeamRule.locked`). The steps of a candidate take the
same lock (`candidate.py`). So a stop, a consent and a decline at the same moment come one after
the other.
"""

import secrets
from collections.abc import Mapping
from datetime import date, datetime, timedelta
from typing import Any, Literal
from uuid import UUID

from django.db import transaction
from django.utils import timezone

from accounts.models import Person
from config.access import token_hash
from config.problems import Problem
from hiring import checks
from hiring.guide import Guide
from hiring.models import MOST_ATTEMPTS, MOST_CANDIDATES, Candidate, Invite, Opening
from interviews import steps
from interviews.models import Interview

type ExtraTime = Literal[0, 25, 50, 100]
type CandidateState = Literal[
    "not_opened", "opened", "in_the_interview", "finished", "declined", "expired", "stopped"
]

LONGEST = timedelta(days=90)
# The consent page names this number.
KEEP = timedelta(days=180)


def questions_of(guide: Guide) -> list[Mapping[str, Any]]:
    """The fields of `interviews.Question` for each question of a guide without gaps."""
    return [
        {
            "type": one.type,
            "topic": one.topic,
            "skill": skill.name,
            "text": one.text,
            "reference": one.reference,
            "points": [point.model_dump() for point in one.points],
            "harder": one.harder.model_dump() if one.harder else {},
            "easier": one.easier.model_dump() if one.easier else {},
        }
        for skill in guide.skills
        for one in skill.questions
    ]


def ready_guide(opening: Opening) -> Guide:
    guide = Guide.model_validate(opening.guide)
    if checks.missing(guide):
        raise Problem(409, "guide_gaps")
    return guide


def check_end(ends_at: datetime) -> None:
    now = timezone.now()
    if not now < ends_at <= now + LONGEST:
        raise Problem(422, "wrong_end")


def _write_link(invite: Invite) -> str:
    """A new token, which only this answer holds. An older link of the invite stops."""
    token = secrets.token_urlsafe(32)
    invite.token_hash = token_hash(token)
    invite.save()
    return token


def invite(
    opening: Opening, key: UUID, label: str, ends_at: datetime, extra_time: ExtraTime
) -> tuple[Invite, str]:
    """Invites somebody new. The first invite locks the guide in the same step. The same key again
    gives the same invite with a new link: the page did not get the first one."""
    made = Candidate.objects.filter(opening=opening, create_key=key).first()
    if made:
        old = made.invites.get(attempt=1)
        if old.opened_at or old.stopped_at or made.declined_on:
            raise Problem(409, "link_used")
        return old, _write_link(old)
    if opening.state != Opening.State.OPEN:
        raise Problem(409, "opening_closed")
    ready_guide(opening)
    check_end(ends_at)
    if opening.candidates.count() >= MOST_CANDIDATES:
        raise Problem(409, "too_many_candidates")
    if opening.locked_at is None:
        opening.locked_at = timezone.now()
        opening.save(update_fields=["locked_at"])
    candidate = Candidate.objects.create(opening=opening, create_key=key, label=label)
    new = Invite(candidate=candidate, create_key=key, ends_at=ends_at, extra_time=extra_time)
    return new, _write_link(new)


def one_more_attempt(
    invite_id: UUID, key: UUID, reason: str, ends_at: datetime, extra_time: ExtraTime
) -> tuple[Invite, str]:
    """A new link for the same candidate. The attempt before ends, and what it holds stays."""
    candidate = Candidate.objects.get(invites=invite_id)
    made = candidate.invites.filter(create_key=key).first()
    if made:
        if made.opened_at or made.stopped_at:
            raise Problem(409, "link_used")
        return made, _write_link(made)
    newest = newest_of(candidate)
    if newest.id != invite_id:
        raise Problem(409, "try_again")
    if newest.attempt >= MOST_ATTEMPTS:
        raise Problem(409, "too_many_attempts")
    check_end(ends_at)
    if state_of(newest) not in ("finished", "expired"):
        stop(newest)
    new = Invite(
        candidate=candidate,
        create_key=key,
        attempt=newest.attempt + 1,
        reason=reason,
        ends_at=ends_at,
        extra_time=extra_time,
    )
    return new, _write_link(new)


def newest_of(candidate: Candidate) -> Invite:
    return candidate.invites.order_by("-attempt")[:1].get()


def stop(invite: Invite) -> None:
    if invite.stopped_at is None:
        invite.stopped_at = timezone.now()
        invite.save(update_fields=["stopped_at"])
        if interview := interview_of(invite):
            steps.stop(interview)


def move_end(invite: Invite, ends_at: datetime) -> None:
    """Also for a link that ended before anybody answered."""
    is_newest = newest_of(invite.candidate).id == invite.id
    if invite.stopped_at or not is_newest or state_of(invite) == "finished":
        raise Problem(409, "link_over")
    check_end(ends_at)
    invite.ends_at = ends_at
    interview = interview_of(invite)
    if interview and interview.state in Interview.OVER:
        # The last day passed before the first question. The candidate begins again at the consent.
        steps.delete(interview.id)
        invite.name = invite.consent_version = invite.cv_text = ""
        invite.consented_at = None
    elif interview:
        steps.move_end(interview.id, ends_at)
    invite.save()


def interview_of(invite: Invite) -> Interview | None:
    return Interview.objects.filter(invite=invite).first()


def state_of(invite: Invite) -> CandidateState:
    """What a member sees. It is worked out each time, so it cannot be old."""
    interview: Interview | None = getattr(invite, "interview", None)
    passed = invite.ends_at <= timezone.now()
    if interview and (interview.state in Interview.OVER or passed):
        if interview.end_reason == "stopped":
            return "stopped"
        by_end_date = interview.end_reason in ("", "end_date")
        if not by_end_date or any(turn.answered_at for turn in interview.turns.all()):
            return "finished"
    if invite.stopped_at:
        return "stopped"
    if passed:
        return "expired"
    if interview and interview.state != Interview.State.READY:
        return "in_the_interview"
    return "opened" if invite.opened_at else "not_opened"


@transaction.atomic
def start_test_run(opening_id: UUID, person: Person, key: UUID) -> Interview:
    """The interview as a candidate would get it, with the guide as it is saved now. It locks
    nothing. The same key again finds the first one."""
    Person.objects.select_for_update().filter(id=person.id).first()
    if made := Interview.objects.filter(person=person, create_key=key).first():
        return made
    opening = Opening.objects.filter(id=opening_id).first()
    if opening is None:
        raise Problem(404, "not_found")
    guide = ready_guide(opening)
    made, _ = steps.create_for_team(
        opening_id, questions_of(guide), checks.minutes(guide), person=person, key=key
    )
    return made


def _last_day(candidate: Candidate) -> date:
    """The day from which the 180 days count."""
    if candidate.declined_on:
        return candidate.declined_on
    days = [
        interview.ended_at or invite.ends_at
        if (interview := interview_of(invite))
        else invite.stopped_at or invite.ends_at
        for invite in candidate.invites.all()
    ]
    return max(days).date()


def delete_old() -> tuple[int, int]:
    """The daily job: candidates and test runs whose 180 days are over. All their rows go."""
    border = (timezone.now() - KEEP).date()
    gone = 0
    for one in Candidate.objects.filter(created_at__date__lte=border).select_related("opening"):
        with transaction.atomic():
            steps.lock_team(one.opening.team_id)
            # A member can give a new attempt between the list and the lock.
            candidate = Candidate.objects.filter(id=one.id).first()
            if candidate and _last_day(candidate) <= border:
                steps.lock_all(Interview.objects.filter(invite__candidate=candidate))
                candidate.delete()
                gone += 1
    runs = Interview.objects.filter(mode="test_run", ends_at__lte=timezone.now() - KEEP)
    test_runs = 0
    for interview_id in list(runs.values_list("id", flat=True)):
        steps.delete(interview_id)
        test_runs += 1
    return gone, test_runs
