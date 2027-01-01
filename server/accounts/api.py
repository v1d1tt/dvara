from functools import cache
from typing import Annotated, Literal
from zoneinfo import available_timezones

from allauth.socialaccount.models import SocialAccount
from django.contrib.auth import logout
from django.db import transaction
from django.http import HttpRequest
from django.middleware.csrf import get_token
from django.utils import timezone
from ninja import Router, Schema, Status
from pydantic import AfterValidator

from accounts.models import Person, Session
from accounts.sign_in import WAYS, Way, is_ready
from config.access import PersonRequest, newcomer, person, read, write
from config.problems import Problem
from config.schemas import Input, Name
from own_accounts.models import OwnAccount
from teams.models import lock_teams_of

sign_in = Router(tags=["sign-in"])
me = Router(tags=["me"])


class SignInWay(Schema):
    way: Way
    ready: bool


class SignIn(Schema):
    who: Literal["nobody", "newcomer", "person"]
    ways: list[SignInWay]


class LinkedWay(Schema):
    way: Way
    label: str


class OwnAccountOut(Schema):
    """Never the key. A member of a team who is not its owner sees only that there is one."""

    last_four: str
    # False: the key cannot be read any more. Somebody must connect the account again.
    works: bool


def own_account_out(
    account: OwnAccount | None, shows_last_four: bool = True
) -> OwnAccountOut | None:
    if account is None:
        return None
    last_four = account.last_four if shows_last_four else ""
    return OwnAccountOut(last_four=last_four, works=account.key() is not None)


Voice = Literal["delia", "aditya", "device"]


class Me(Schema):
    email: str
    name: str
    time_zone: str
    is_adult: bool
    is_complete: bool
    google_service: bool
    voice_on: bool
    voice: Voice | None
    only_i_end: bool
    sign_ins: list[LinkedWay]
    own_account: OwnAccountOut | None


@cache
def time_zones() -> set[str]:
    return available_timezones()


def known_time_zone(name: str) -> str:
    if name not in time_zones():
        raise ValueError("unknown time zone")
    return name


class MeChange(Input):
    name: Name | None = None
    time_zone: Annotated[str, AfterValidator(known_time_zone)] | None = None
    # Nobody can take it back: a person under 18 deletes the account.
    is_adult: Literal[True] | None = None
    google_service: bool | None = None
    voice_on: bool | None = None
    voice: Voice | None = None
    only_i_end: bool | None = None


CHOICES = ("google_service", "voice_on", "voice", "only_i_end")


class DeleteWord(Input):
    word: Literal["delete"]


@sign_in.get("", auth=None, response=SignIn)
def show_sign_in(request: HttpRequest) -> SignIn:
    """The first call of the page. It also sets the cookie that every write needs."""
    get_token(request)
    caller = request.user
    who: Literal["nobody", "newcomer", "person"] = "nobody"
    if caller.is_authenticated:
        who = "person" if caller.is_complete else "newcomer"
    return SignIn(who=who, ways=[SignInWay(way=way, ready=is_ready(way)) for way in WAYS])


def describe(caller: Person) -> Me:
    accounts = SocialAccount.objects.filter(user=caller).order_by("provider")
    return Me(
        email=caller.email,
        name=caller.name,
        time_zone=caller.time_zone,
        is_adult=caller.adult_confirmed_at is not None,
        is_complete=caller.is_complete,
        google_service=caller.google_service,
        voice_on=caller.voice_on,
        voice=caller.voice or None,  # type: ignore[arg-type]
        only_i_end=caller.only_i_end,
        sign_ins=[
            LinkedWay(way=account.provider, label=account.extra_data.get("label", ""))
            for account in accounts
        ],
        own_account=own_account_out(OwnAccount.objects.filter(person=caller).first()),
    )


def locked(caller: Person) -> Person:
    """The person, for a write. A second write for the same person waits."""
    row = Person.objects.select_for_update().filter(id=caller.id).first()
    if row is None:
        raise Problem(401, "sign_in")
    return row


@me.get("", auth=read(newcomer), response=Me)
def show_me(request: PersonRequest) -> Me:
    return describe(request.auth)


@me.patch("", auth=write(newcomer), response=Me)
def change_me(request: PersonRequest, change: MeChange) -> Me:
    with transaction.atomic():
        caller = locked(request.auth)
        if change.name is not None:
            caller.name = change.name
        if change.time_zone is not None:
            caller.time_zone = change.time_zone
        if change.is_adult and caller.adult_confirmed_at is None:
            caller.adult_confirmed_at = timezone.now()
        for name in CHOICES:
            if (value := getattr(change, name)) is not None:
                setattr(caller, name, value)
        caller.save(update_fields=["name", "time_zone", "adult_confirmed_at", *CHOICES])
    return describe(caller)


@me.delete("", auth=write(newcomer), response={204: None})
def delete_me(request: PersonRequest, body: DeleteWord) -> Status[None]:
    """Everything with a link to the person goes with it. The database follows the links."""
    with transaction.atomic():
        lock_teams_of(request.auth)
        caller = locked(request.auth)
        if caller.owned_teams.exists():
            raise Problem(409, "owns_a_team")
        caller.delete()
    logout(request)
    return Status(204, None)


@me.delete("/session", auth=write(newcomer), response={204: None})
def sign_out(request: PersonRequest) -> Status[None]:
    logout(request)
    return Status(204, None)


@me.delete("/sessions", auth=write(newcomer), response={204: None})
def sign_out_everywhere(request: PersonRequest) -> Status[None]:
    Session.objects.filter(person=request.auth).delete()
    logout(request)
    return Status(204, None)


@me.delete("/sign-ins/{way}", auth=write(person), response=Me)
def remove_sign_in(request: PersonRequest, way: Way) -> Me:
    with transaction.atomic():
        caller = locked(request.auth)
        accounts = SocialAccount.objects.filter(user=caller)
        if not accounts.filter(provider=way).exists():
            raise Problem(404, "not_found")
        if not accounts.exclude(provider=way).exists():
            raise Problem(409, "last_way")
        accounts.filter(provider=way).delete()
    return describe(caller)
