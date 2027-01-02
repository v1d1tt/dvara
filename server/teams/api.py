import hashlib
import secrets
from datetime import datetime
from uuid import UUID

from django.db import transaction
from django.utils import timezone
from ninja import Router, Schema, Status

from accounts.api import OwnAccountOut, locked, own_account_out
from accounts.models import Person
from config.access import (
    MemberRequest,
    PersonRequest,
    few,
    member,
    owner,
    owner_or_the_member,
    person,
    read,
    write,
)
from config.problems import Problem
from config.schemas import Input, Line, Name
from interviews.models import Interview
from interviews.steps import lock_all
from own_accounts.models import OwnAccount
from teams.models import MemberInvite, Membership, Team, invite_end

teams = Router(tags=["teams"])
invites = Router(tags=["member invites"])


class TeamLine(Schema):
    id: UUID
    name: str
    role: str


class MemberOut(Schema):
    id: UUID
    name: str
    email: str
    role: str
    is_me: bool


class InviteOut(Schema):
    id: UUID
    created_at: datetime
    ends_at: datetime


class TeamOut(Schema):
    id: UUID
    name: str
    contact_line: str
    role: str
    members: list[MemberOut]
    # Only the owner sees them.
    member_invites: list[InviteOut]
    own_account: OwnAccountOut | None


class TeamCreate(Input):
    key: UUID
    name: Name


class TeamChange(Input):
    name: Name | None = None
    contact_line: Line | None = None


class TeamDelete(Input):
    name: Line


class NewOwner(Input):
    person: UUID


class InviteCreate(Input):
    key: UUID


class NewInvite(InviteOut):
    # The only time that the server shows it. The database has only the hash.
    token: str


class InviteToken(Input):
    token: Line


class OpenInvite(Schema):
    team: UUID
    team_name: str
    owner_name: str
    is_member: bool


def line(membership: Membership) -> TeamLine:
    return TeamLine(id=membership.team_id, name=membership.team.name, role=membership.role)


def describe(caller: Membership) -> TeamOut:
    team = caller.team
    everybody = team.memberships.select_related("person", "team").order_by("joined_at", "id")
    open_invites = team.member_invites.filter(used_at=None, ends_at__gt=timezone.now())
    return TeamOut(
        id=team.id,
        name=team.name,
        contact_line=team.contact_line,
        role=caller.role,
        members=[
            MemberOut(
                id=one.person_id,
                name=one.person.name,
                email=one.person.email,
                role=one.role,
                is_me=one.person_id == caller.person_id,
            )
            for one in everybody
        ],
        member_invites=[
            InviteOut(id=one.id, created_at=one.created_at, ends_at=one.ends_at)
            for one in open_invites.order_by("created_at")
        ]
        if caller.is_owner
        else [],
        own_account=own_account_out(
            OwnAccount.objects.filter(team=team).first(), shows_last_four=caller.is_owner
        ),
    )


@teams.get("", auth=read(person), response=list[TeamLine])
def list_teams(request: PersonRequest) -> list[TeamLine]:
    mine = Membership.objects.select_related("team").filter(person=request.auth)
    return [line(one) for one in mine.order_by("team__name", "team_id")]


@teams.post("", auth=write(person), response=TeamLine)
def create_team(request: PersonRequest, body: TeamCreate) -> TeamLine:
    with transaction.atomic():
        caller = locked(request.auth)
        mine = Membership.objects.select_related("team").filter(person=caller)
        membership = mine.filter(team__create_key=body.key).first()
        if membership is None:
            team = Team.objects.create(name=body.name, owner=caller, create_key=body.key)
            membership = Membership.objects.create(team=team, person=caller)
    return line(membership)


@teams.get("/{uuid:team}", auth=read(member), response=TeamOut)
def show_team(request: MemberRequest, team: UUID) -> TeamOut:
    return describe(request.auth)


@teams.patch("/{uuid:team}", auth=write(owner), response=TeamOut)
def change_team(request: MemberRequest, team: UUID, change: TeamChange) -> TeamOut:
    with transaction.atomic():
        caller = owner.locked(request)
        if change.name is not None:
            caller.team.name = change.name
        if change.contact_line is not None:
            caller.team.contact_line = change.contact_line
        caller.team.save(update_fields=["name", "contact_line"])
    return describe(caller)


@teams.delete("/{uuid:team}", auth=write(owner), response={204: None})
def delete_team(request: MemberRequest, team: UUID, body: TeamDelete) -> Status[None]:
    with transaction.atomic():
        caller = owner.locked(request)
        if body.name != caller.team.name:
            raise Problem(422, "wrong_name")
        lock_all(Interview.objects.filter(opening__team=team))
        caller.team.delete()
    return Status(204, None)


@teams.delete(
    "/{uuid:team}/members/{uuid:person}", auth=write(owner_or_the_member), response={204: None}
)
def remove_member(request: MemberRequest, team: UUID, person: UUID) -> Status[None]:
    with transaction.atomic():
        caller = owner_or_the_member.locked(request)
        gone = Membership.objects.select_related("team").filter(team_id=team, person_id=person)
        membership = gone.first()
        if membership is None:
            raise Problem(404, "not_found")
        if caller.team.owner_id == person:
            raise Problem(409, "owner_stays")
        membership.delete()
    return Status(204, None)


@teams.post("/{uuid:team}/owner", auth=write(owner), response=TeamOut)
def hand_over(request: MemberRequest, team: UUID, body: NewOwner) -> TeamOut:
    with transaction.atomic():
        caller = owner.locked(request)
        if not Membership.objects.filter(team_id=team, person_id=body.person).exists():
            raise Problem(404, "not_found")
        caller.team.owner_id = body.person
        caller.team.save(update_fields=["owner"])
    return describe(caller)


def hashed(token: str) -> str:
    # The token has 256 random bits, so a fast hash is enough: nobody can try them all.
    return hashlib.sha256(token.encode()).hexdigest()


@teams.post("/{uuid:team}/member-invites", auth=write(owner), response=NewInvite)
def create_member_invite(request: MemberRequest, team: UUID, body: InviteCreate) -> NewInvite:
    """The same key again gives the same invite with a new token. The first token stops then:
    the page did not get it, or it would not ask again."""
    token = secrets.token_urlsafe(32)
    with transaction.atomic():
        owner.locked(request)
        invite = MemberInvite.objects.filter(team_id=team, create_key=body.key).first()
        if invite is None:
            invite = MemberInvite(team_id=team, create_key=body.key)
        elif invite.used_at is not None:
            raise Problem(409, "invite_used")
        invite.token_hash = hashed(token)
        invite.ends_at = invite_end()
        invite.save()
    return NewInvite(
        id=invite.id, created_at=invite.created_at, ends_at=invite.ends_at, token=token
    )


@teams.delete("/{uuid:team}/member-invites/{uuid:invite}", auth=write(owner), response={204: None})
def delete_member_invite(request: MemberRequest, team: UUID, invite: UUID) -> Status[None]:
    with transaction.atomic():
        owner.locked(request)
        count, _ = MemberInvite.objects.filter(team_id=team, id=invite, used_at=None).delete()
        if not count:
            raise Problem(404, "not_found")
    return Status(204, None)


def check_invite(token: str, caller: Person) -> tuple[MemberInvite, bool]:
    """The invite of this token, and whether the caller is in the team already."""
    invite = (
        MemberInvite.objects.select_related("team__owner").filter(token_hash=hashed(token)).first()
    )
    if invite is None:
        raise Problem(404, "invite_unknown")
    if Membership.objects.filter(team_id=invite.team_id, person=caller).exists():
        return invite, True
    if invite.used_at is not None:
        raise Problem(409, "invite_used")
    if invite.ends_at <= timezone.now():
        raise Problem(410, "invite_ended")
    return invite, False


@invites.post("/open", auth=few(person), response=OpenInvite)
def open_member_invite(request: PersonRequest, body: InviteToken) -> OpenInvite:
    invite, is_member = check_invite(body.token, request.auth)
    return OpenInvite(
        team=invite.team_id,
        team_name=invite.team.name,
        owner_name=invite.team.owner.name,
        is_member=is_member,
    )


@invites.post("/accept", auth=few(person), response=TeamLine)
def accept_member_invite(request: PersonRequest, body: InviteToken) -> TeamLine:
    with transaction.atomic():
        invite, _ = check_invite(body.token, request.auth)
        # Two people with the same link: the second one waits here and then sees 'used'.
        Team.objects.select_for_update().filter(id=invite.team_id).first()
        invite, is_member = check_invite(body.token, request.auth)
        if not is_member:
            Membership.objects.create(team=invite.team, person=request.auth)
            invite.used_at = timezone.now()
            invite.save(update_fields=["used_at"])
        membership = Membership.objects.select_related("team").get(
            team_id=invite.team_id, person=request.auth
        )
    return line(membership)
