from typing import Annotated
from uuid import UUID

from django.db import transaction
from django.http import HttpResponse, HttpResponseRedirect
from ninja import Query, Router, Schema, Status

from accounts.api import locked
from config.access import MemberRequest, PersonRequest, owner, person, write
from own_accounts import openrouter
from own_accounts.models import OwnAccount
from teams.models import Team

mine = Router(tags=["own account"])
of_a_team = Router(tags=["own account"])


class WayToOpenRouter(Schema):
    address: str


@mine.post("", auth=write(person), response=WayToOpenRouter)
def connect(request: PersonRequest) -> WayToOpenRouter:
    return WayToOpenRouter(address=openrouter.begin(request))


@of_a_team.post("/{uuid:team}/own-account", auth=write(owner), response=WayToOpenRouter)
def connect_team(request: MemberRequest, team: UUID) -> WayToOpenRouter:
    return WayToOpenRouter(address=openrouter.begin(request, team))


Text = Annotated[str, Query(max_length=500)]


@mine.get("/callback", auth=write(person), include_in_schema=False)
def come_back(request: PersonRequest, value: Text = "", code: Text = "") -> HttpResponse:
    """The browser comes back from OpenRouter. This is a read that writes: the random value does
    the work of the CSRF header."""
    began = openrouter.take(request, value)
    page = f"/teams/{began.team_id}" if began and began.team_id else "/settings"
    try:
        if began is None or not code:
            raise openrouter.NotConnected
        save(request, began.team_id, openrouter.key_for(code, began.verifier))
    except openrouter.NotConnected:
        return HttpResponseRedirect(f"{page}?own_account=failed")
    return HttpResponseRedirect(f"{page}?own_account=connected")


@transaction.atomic
def save(request: PersonRequest, team_id: UUID | None, key: str) -> None:
    if team_id:
        # The caller can lose the team while the browser is at OpenRouter.
        team = Team.objects.select_for_update().filter(id=team_id, owner=request.auth).first()
        if team is None:
            raise openrouter.NotConnected
        account = OwnAccount(team=team)
        OwnAccount.objects.filter(team=team).delete()
    else:
        account = OwnAccount(person=locked(request.auth))
        OwnAccount.objects.filter(person=request.auth).delete()
    account.hide(key)
    account.save()


@mine.delete("", auth=write(person), response={204: None})
def remove(request: PersonRequest) -> Status[None]:
    """At once: each call to a model reads the row again."""
    OwnAccount.objects.filter(person=request.auth).delete()
    return Status(204, None)


@of_a_team.delete("/{uuid:team}/own-account", auth=write(owner), response={204: None})
def remove_from_team(request: MemberRequest, team: UUID) -> Status[None]:
    OwnAccount.objects.filter(team_id=team).delete()
    return Status(204, None)
