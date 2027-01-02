"""Openings of a team and their guides. Each route names its rule from `config/access.py`, so a
person outside the team gets the same 404 as for an opening that does not exist."""

from datetime import datetime
from typing import Annotated, Literal, cast
from uuid import UUID

from asgiref.sync import sync_to_async
from django.db import transaction
from django.db.models import Count
from django.utils import timezone
from ninja import Router, Schema, Status
from pydantic import AfterValidator, StringConstraints

from config.access import (
    MemberRequest,
    ai,
    member,
    member_of_opening,
    owner_of_opening,
    read,
    write,
)
from config.problems import Problem
from config.schemas import Input, Line, clean_text, has_ink, one_line
from content.library import cards, field_of, fields
from hiring import checks, drafting, scores
from hiring.guide import Easier, Guide, Harder, Point, Question
from hiring.models import MOST_OPENINGS, Opening
from interviews.api import give_connection_back
from interviews.models import Interview
from interviews.steps import lock_all
from interviews.work import finish_anyway

of_a_team = Router(tags=["openings"])
openings = Router(tags=["openings"])

Title = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=120),
    AfterValidator(one_line),
    AfterValidator(has_ink),
]
Description = Annotated[str, AfterValidator(clean_text), StringConstraints(max_length=10_000)]
NextSteps = Annotated[str, AfterValidator(clean_text), StringConstraints(max_length=1000)]
Wishes = Annotated[str, AfterValidator(clean_text), StringConstraints(max_length=500)]
State = Literal["open", "closed"]


class OpeningLine(Schema):
    id: UUID
    title: str
    state: State
    locked: bool
    candidates: int


class Openings(Schema):
    team_name: str
    # A new opening starts with it.
    contact_line: str
    openings: list[OpeningLine]


class OpeningCreate(Input):
    key: UUID
    title: Title
    description: Description = ""
    # Without it the opening starts with the one of the team.
    contact_line: Line | None = None
    next_steps: NextSteps = ""
    camera: bool = False


class OpeningChange(Input):
    # The version of the details that the page began with.
    version: int
    title: Title | None = None
    description: Description | None = None
    contact_line: Line | None = None
    next_steps: NextSteps | None = None
    camera: bool | None = None
    state: State | None = None


class OpeningDelete(Input):
    title: Line


class GuideSave(Input):
    # The version of the guide that the page began with.
    version: int
    guide: Guide


class CopyIn(Input):
    key: UUID


class Copied(Schema):
    id: UUID


class DraftIn(Input):
    wishes: Wishes = ""


class DraftOut(Schema):
    guide: Guide
    removed: int
    unfilled: int


class ScoreTable(Schema):
    points: int
    # For the scores 0 to 5, in this order.
    rows: list[str]


class OpeningOut(Schema):
    id: UUID
    team_id: UUID
    team_name: str
    # Of the caller. Only the owner deletes.
    role: str
    title: str
    description: str
    contact_line: str
    next_steps: str
    camera: bool
    state: State
    locked: bool
    candidates: int
    version: int
    saved_by: str | None
    saved_at: datetime | None
    guide: Guide
    guide_version: int
    guide_saved_by: str | None
    guide_saved_at: datetime | None
    # Empty: the guide is ready.
    missing: list[checks.Gap]
    warnings: list[checks.Warning]
    minutes_limit: int
    questions_limit: int
    score_tables: list[ScoreTable]


class Newer(Schema):
    """Somebody else saved after the page began. Nothing was changed."""

    code: str
    opening: OpeningOut


class Card(Schema):
    topic: str
    field: str
    title: str
    question: Question


def describe(opening_id: UUID, role: str) -> OpeningOut:
    found = Opening.objects.select_related("team", "saved_by", "guide_saved_by")
    opening = found.filter(id=opening_id).first()
    if opening is None:
        raise Problem(404, "not_found")
    guide = Guide.model_validate(opening.guide)
    return OpeningOut(
        id=opening.id,
        team_id=opening.team_id,
        team_name=opening.team.name,
        role=role,
        title=opening.title,
        description=opening.description,
        contact_line=opening.contact_line,
        next_steps=opening.next_steps,
        camera=opening.camera,
        state=cast(State, opening.state),
        locked=opening.locked_at is not None,
        candidates=opening.candidates.count(),
        version=opening.version,
        saved_by=opening.saved_by.name if opening.saved_by else None,
        saved_at=opening.saved_at,
        guide=guide,
        guide_version=opening.guide_version,
        guide_saved_by=opening.guide_saved_by.name if opening.guide_saved_by else None,
        guide_saved_at=opening.guide_saved_at,
        missing=checks.missing(guide),
        warnings=checks.warnings(guide),
        minutes_limit=checks.MINUTES,
        questions_limit=checks.MAIN_QUESTIONS,
        score_tables=[ScoreTable(points=n, rows=scores.table(n)) for n in (3, 4, 5)],
    )


def _mine(opening_id: UUID) -> Opening:
    """The opening with its row locked, after `member_of_opening.locked`."""
    opening = Opening.objects.select_for_update().filter(id=opening_id).first()
    if opening is None:
        raise Problem(404, "not_found")
    return opening


@of_a_team.get("/{uuid:team}/openings", auth=read(member), response=Openings)
def list_openings(request: MemberRequest, team: UUID, state: State | None = None) -> Openings:
    mine = Opening.objects.filter(team_id=team).only("id", "title", "state", "locked_at")
    if state:
        mine = mine.filter(state=state)
    return Openings(
        team_name=request.auth.team.name,
        contact_line=request.auth.team.contact_line,
        openings=[
            OpeningLine(
                id=one.id,
                title=one.title,
                state=cast(State, one.state),
                locked=one.locked_at is not None,
                candidates=one.count,
            )
            for one in mine.annotate(count=Count("candidates")).order_by("-created_at", "id")
        ],
    )


def _room_for_one_more(team_id: UUID) -> None:
    """The caller holds the lock of the team, so two of them cannot both take the last place."""
    if Opening.objects.filter(team_id=team_id).count() >= MOST_OPENINGS:
        raise Problem(409, "too_many_openings")


@of_a_team.post("/{uuid:team}/openings", auth=write(member), response=OpeningOut)
def create_opening(request: MemberRequest, team: UUID, body: OpeningCreate) -> OpeningOut:
    with transaction.atomic():
        caller = member.locked(request)
        opening = Opening.objects.filter(team_id=team, create_key=body.key).first()
        if opening is None:
            _room_for_one_more(team)
            details = body.model_dump(exclude={"key"})
            if body.contact_line is None:
                details["contact_line"] = caller.team.contact_line
            opening = Opening.objects.create(team_id=team, create_key=body.key, **details)
    return describe(opening.id, caller.role)


@openings.get("/{uuid:opening}", auth=read(member_of_opening), response=OpeningOut)
def show_opening(request: MemberRequest, opening: UUID) -> OpeningOut:
    return describe(opening, request.auth.role)


@openings.patch(
    "/{uuid:opening}", auth=write(member_of_opening), response={200: OpeningOut, 409: Newer}
)
def change_opening(
    request: MemberRequest, opening: UUID, change: OpeningChange
) -> OpeningOut | Status[Newer]:
    wanted = change.model_dump(exclude={"version"}, exclude_none=True)
    newer = False
    with transaction.atomic():
        caller = member_of_opening.locked(request)
        mine = _mine(opening)
        differ = {name: value for name, value in wanted.items() if getattr(mine, name) != value}
        # The same change a second time finds nothing to do, so it is not a conflict.
        if differ and change.version != mine.version:
            newer = True
        elif differ:
            for name, value in differ.items():
                setattr(mine, name, value)
            mine.version += 1
            mine.saved_by, mine.saved_at = caller.person, timezone.now()
            mine.save(update_fields=[*differ, "version", "saved_by", "saved_at"])
    if newer:
        return Status(409, Newer(code="newer_details", opening=describe(opening, caller.role)))
    return describe(opening, caller.role)


@openings.delete("/{uuid:opening}", auth=write(owner_of_opening), response={204: None})
def delete_opening(request: MemberRequest, opening: UUID, body: OpeningDelete) -> Status[None]:
    with transaction.atomic():
        owner_of_opening.locked(request)
        mine = _mine(opening)
        if body.title != mine.title:
            raise Problem(422, "wrong_name")
        lock_all(Interview.objects.filter(opening=mine))
        mine.delete()
    return Status(204, None)


@openings.put(
    "/{uuid:opening}/guide",
    auth=write(member_of_opening),
    response={200: OpeningOut, 409: Newer},
)
def save_guide(
    request: MemberRequest, opening: UUID, body: GuideSave
) -> OpeningOut | Status[Newer]:
    guide = body.guide.model_dump()
    newer = False
    with transaction.atomic():
        caller = member_of_opening.locked(request)
        mine = _mine(opening)
        if mine.locked_at is not None:
            raise Problem(409, "locked")
        if guide != Guide.model_validate(mine.guide).model_dump():
            if body.version != mine.guide_version:
                newer = True
            else:
                mine.guide = guide
                mine.guide_version += 1
                mine.guide_saved_by, mine.guide_saved_at = caller.person, timezone.now()
                mine.save(
                    update_fields=["guide", "guide_version", "guide_saved_by", "guide_saved_at"]
                )
    if newer:
        return Status(409, Newer(code="newer_guide", opening=describe(opening, caller.role)))
    return describe(opening, caller.role)


def _order(request: MemberRequest, opening_id: UUID, wishes: str) -> drafting.Order:
    opening = Opening.objects.filter(id=opening_id).first()
    if opening is None:
        raise Problem(404, "not_found")
    if opening.locked_at is not None:
        raise Problem(409, "locked")
    if not opening.description:
        raise Problem(409, "no_description")
    return drafting.Order(
        team_id=opening.team_id,
        email=request.auth.person.email,
        title=opening.title,
        description=opening.description,
        wishes=wishes,
    )


@openings.post("/{uuid:opening}/draft", auth=ai(member_of_opening), response=DraftOut)
async def draft_guide(request: MemberRequest, opening: UUID, body: DraftIn) -> DraftOut:
    order = await sync_to_async(_order)(request, opening, body.wishes)
    await give_connection_back()
    draft = await finish_anyway(drafting.make(order))
    return DraftOut(guide=draft.guide, removed=draft.removed, unfilled=draft.unfilled)


@openings.post("/{uuid:opening}/copy", auth=write(member_of_opening), response=Copied)
def copy_opening(request: MemberRequest, opening: UUID, body: CopyIn) -> Copied:
    """All but the lock. The new one is open, and its guide can be changed."""
    with transaction.atomic():
        caller = member_of_opening.locked(request)
        old = _mine(opening)
        new = Opening.objects.filter(team_id=old.team_id, create_key=body.key).first()
        if new is None:
            _room_for_one_more(old.team_id)
            new = Opening.objects.create(
                team_id=old.team_id,
                create_key=body.key,
                title=f"{old.title[:113]} (copy)",
                description=old.description,
                contact_line=old.contact_line,
                next_steps=old.next_steps,
                camera=old.camera,
                guide=old.guide,
                guide_saved_by=caller.person,
                guide_saved_at=timezone.now(),
            )
    return Copied(id=new.id)


@openings.get("/{uuid:opening}/cards", auth=read(member_of_opening), response=list[Card])
def list_cards(request: MemberRequest, opening: UUID) -> list[Card]:
    """Our concept cards. The repo is public, so a candidate can read each of them."""
    return [
        Card(
            topic=topic,
            field=fields()[field_of(topic)],
            title=card.title,
            question=Question(
                type="concepts",
                topic=topic,
                text=card.question,
                reference=card.reference.strip(),
                points=[Point(**point.model_dump()) for point in card.points],
                harder=Harder(**card.harder.model_dump()),
                easier=Easier(**card.easier.model_dump()),
                minutes=5,
            ),
        )
        for topic, card in cards().items()
    ]
