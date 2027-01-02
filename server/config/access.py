"""Who may call a route. This is the only place that decides it (ADR 0009).

Each route names one rule: `@router.get("", auth=person)`. A route without a rule is closed.
`who` is the word in docs/security/endpoints.md, and a test compares the two. The word around the
rule is the limit of the route: `auth=read(person)`. It counts each call, also a refused one.

A person who is not in a team gets the same 404 for it as for a team that does not exist.
"""

import hashlib
from collections.abc import Callable
from typing import Any
from uuid import UUID

from django.conf import settings
from django.db.models import Q, QuerySet
from django.http import HttpRequest
from django.utils.crypto import constant_time_compare
from ninja.security import HttpBearer

from accounts.models import Person
from config.problems import Problem
from interviews.models import Interview
from limits.address import address_of, hidden
from limits.rates import Limit, count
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
        mine = Membership.objects.select_related("team", "person").filter(person=caller)
        membership = mine.filter(team__in=self.team(request)).first()
        if membership is None:
            raise Problem(404, "not_found")
        if not self.allows(membership, request):
            raise Problem(403, "owner_only")
        return membership

    def team(self, request: HttpRequest) -> QuerySet[Team]:
        """The team that the address is about."""
        return Team.objects.filter(id=id_in_address(request, "team"))

    def locked(self, request: HttpRequest) -> Membership:
        """Call this first in the transaction of each write to a team. Only one write to a team
        runs at a time, and the rule is checked again: the caller may have lost the right."""
        list(self.team(request).select_for_update(of=("self",)))
        membership = self(request)
        if membership is None:
            raise Problem(401, "sign_in")
        return membership


class InviteRule(TeamRule):
    """For a route with `{uuid:invite}` in its address: a rule for the team of the invite."""

    def team(self, request: HttpRequest) -> QuerySet[Team]:
        invite = id_in_address(request, "invite")
        return Team.objects.filter(openings__candidates__invites__id=invite)


class OpeningRule(TeamRule):
    """For a route with `{uuid:opening}` in its address: a rule for the team of the opening."""

    def team(self, request: HttpRequest) -> QuerySet[Team]:
        return Team.objects.filter(openings__id=id_in_address(request, "opening"))


def token_hash(token: str) -> str:
    """A token is random and long, so a simple hash is enough."""
    return hashlib.sha256(token.encode()).hexdigest()


def interview_of_cookie(request: HttpRequest) -> Interview | None:
    """The one interview that the cookie of a visitor or a candidate opens."""
    token = request.COOKIES.get(settings.INTERVIEW_COOKIE_NAME)
    return Interview.objects.filter(cookie_hash=token_hash(token)).first() if token else None


class Holder:
    """For a route with `{uuid:interview}` in its address. An interview belongs to a person, or to
    the browser that has its cookie. Some routes are only for a person, or not for a candidate."""

    def __init__(self, who: str, cookie: bool, candidate: bool = True) -> None:
        self.who = who
        self.cookie = cookie
        self.candidate = candidate

    def __call__(self, request: HttpRequest) -> Interview | None:
        interview = self._find(request)
        if interview and interview.mode == "candidate" and not self.candidate:
            raise Problem(404, "not_found")
        return interview

    def _find(self, request: HttpRequest) -> Interview | None:
        wanted = id_in_address(request, "interview")
        by_cookie = interview_of_cookie(request) if self.cookie else None
        if by_cookie and by_cookie.id == wanted:
            return by_cookie
        caller = person(request)
        if caller is None:
            if by_cookie:
                raise Problem(404, "not_found")
            return None
        mine = Interview.objects.filter(
            # A test run shows the guide of a team, so it closes when the person leaves the team.
            Q(opening=None) | Q(opening__team__memberships__person=caller),
            person=caller,
            id=wanted,
        )
        interview = mine.first()
        if interview is None:
            raise Problem(404, "not_found")
        return interview


class CandidateRule:
    """For a route without an ID: the cookie says which interview it is."""

    who = "candidate"

    def __call__(self, request: HttpRequest) -> Interview | None:
        interview = interview_of_cookie(request)
        return interview if interview and interview.mode == "candidate" else None


def id_in_address(request: HttpRequest, name: str) -> UUID:
    assert request.resolver_match is not None  # noqa: S101  Django sets it before the view.
    # Ninja gives the ID as text here. A text is never equal to a UUID.
    return UUID(str(request.resolver_match.kwargs[name]))


class Everybody:
    who = "all"

    def __call__(self, request: HttpRequest) -> bool:
        return True


class Limited:
    """A rule with a limit for each minute. The caller is the person, the interview of a cookie,
    or the network address."""

    def __init__(self, rule: Callable[[HttpRequest], Any], limit: Limit) -> None:
        self.who: str = rule.who  # type: ignore[attr-defined]
        self.rule = rule
        self.limit = limit

    def __call__(self, request: HttpRequest) -> Any:
        try:
            found = self.rule(request)
        except Problem:
            self._count(request, None)
            raise
        self._count(request, found)
        return found

    def _count(self, request: HttpRequest, found: object) -> None:
        if isinstance(found, Interview) and (self.limit == "speech" or found.person_id is None):
            caller = f"interview {found.id}"
        elif self.limit != "open" and request.user.is_authenticated:
            caller = f"person {request.user.id}"
        else:
            caller = f"address {address_of(request)}"
        count(self.limit, hidden("caller", caller))


def read(rule: Callable[[HttpRequest], Any]) -> Limited:
    return Limited(rule, "read")


def write(rule: Callable[[HttpRequest], Any]) -> Limited:
    return Limited(rule, "write")


def ai(rule: Callable[[HttpRequest], Any]) -> Limited:
    return Limited(rule, "ai")


def pieces(rule: Callable[[HttpRequest], Any]) -> Limited:
    """Spoken pieces. It counts them for each interview."""
    return Limited(rule, "speech")


def few(rule: Callable[[HttpRequest], Any]) -> Limited:
    """The class 'open' of the table: it always counts the network address."""
    return Limited(rule, "open")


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
member_of_opening = OpeningRule("member", lambda mine, request: True)
member_of_invite = InviteRule("member", lambda mine, request: True)
owner_of_opening = OpeningRule("owner", lambda mine, request: mine.is_owner)
holder = Holder("holder", cookie=True)
holder_but_no_candidate = Holder("holder, but never a candidate", cookie=True, candidate=False)
person_who_holds_it = Holder("person who holds it", cookie=False)
candidate = CandidateRule()
everybody = Everybody()
job = JobSecret()
