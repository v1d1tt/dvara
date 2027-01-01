"""Who may call a route. This is the only place that decides it (ADR 0009).

Each route names one rule: `@router.get("", auth=person)`. A route without a rule is closed.
`who` is the word in docs/security/endpoints.md, and a test compares the two.

A person who is not in a team gets the same 404 for it as for a team that does not exist.
"""

from collections.abc import Callable
from uuid import UUID

from django.conf import settings
from django.http import HttpRequest
from django.utils.crypto import constant_time_compare
from ninja.security import HttpBearer

from accounts.models import Person
from config.problems import Problem
from interviews.models import Interview
from teams.models import Membership, Team


class PersonRequest(HttpRequest):
    """A call after the rule `newcomer` or `person`."""

    auth: Person


class MemberRequest(HttpRequest):
    """A call after a rule for a team. `auth` is the membership of the caller."""

    auth: Membership


class HolderRequest(HttpRequest):
    """A call after a rule for an interview. `auth` is the interview of the caller."""

    auth: Interview


def closed(request: HttpRequest) -> None:
    """The rule for a route without a rule: nobody gets in."""


class Newcomer:
    who = "newcomer"

    def __call__(self, request: HttpRequest) -> Person | None:
        return request.user if request.user.is_authenticated else None


class CompletePerson(Newcomer):
    who = "person"

    def __call__(self, request: HttpRequest) -> Person | None:
        caller = super().__call__(request)
        if caller and not caller.is_complete:
            raise Problem(403, "finish_first")
        return caller


class TeamRule:
    """For a route with `{uuid:team}` in its address."""

    def __init__(self, who: str, allows: Callable[[Membership, HttpRequest], bool]) -> None:
        self.who = who
        self.allows = allows

    def __call__(self, request: HttpRequest) -> Membership | None:
        caller = person(request)
        if caller is None:
            return None
        membership = (
            Membership.objects.select_related("team", "person")
            .filter(person=caller, team_id=id_in_address(request, "team"))
            .first()
        )
        if membership is None:
            raise Problem(404, "not_found")
        if not self.allows(membership, request):
            raise Problem(403, "owner_only")
        return membership

    def locked(self, request: HttpRequest) -> Membership:
        """Call this first in the transaction of each write to a team. Only one write to a team
        runs at a time, and the rule is checked again: the caller may have lost the right."""
        Team.objects.select_for_update().filter(id=id_in_address(request, "team")).first()
        membership = self(request)
        if membership is None:
            raise Problem(401, "sign_in")
        return membership


class Holder:
    """For a route with `{uuid:interview}` in its address."""

    def __init__(self, who: str) -> None:
        self.who = who

    def __call__(self, request: HttpRequest) -> Interview | None:
        caller = person(request)
        if caller is None:
            return None
        interview = Interview.objects.filter(
            person=caller, id=id_in_address(request, "interview")
        ).first()
        if interview is None:
            raise Problem(404, "not_found")
        return interview


def id_in_address(request: HttpRequest, name: str) -> UUID:
    assert request.resolver_match is not None  # noqa: S101  Django sets it before the view.
    # Ninja gives the ID as text here. A text is never equal to a UUID.
    return UUID(str(request.resolver_match.kwargs[name]))


class JobSecret(HttpBearer):
    """The host sends this secret with each scheduled call."""

    who = "job"

    def authenticate(self, request: HttpRequest, token: str) -> bool:
        return bool(settings.CRON_SECRET) and constant_time_compare(token, settings.CRON_SECRET)


newcomer = Newcomer()
person = CompletePerson()
member = TeamRule("member", lambda mine, request: True)
owner = TeamRule("owner", lambda mine, request: mine.is_owner)
owner_or_the_member = TeamRule(
    "owner, or the member",
    lambda mine, request: mine.is_owner or id_in_address(request, "person") == mine.person_id,
)
holder = Holder("holder")
person_who_holds_it = Holder("person who holds it")
job = JobSecret()
