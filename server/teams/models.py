import uuid
from datetime import datetime, timedelta
from typing import ClassVar

from django.db import models
from django.utils import timezone

from accounts.models import Person

INVITE_LIFE = timedelta(days=7)


class Team(models.Model):
    """A workspace for recruiters.

    The owner is a column that cannot be empty, so a team always has exactly one. A second rule in
    the database (migration 0002) says that the owner is also a member.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=80)
    contact_line = models.CharField(max_length=200, blank=True)
    owner = models.ForeignKey(Person, on_delete=models.PROTECT, related_name="owned_teams")
    # The page makes this key once. The same call a second time finds the team of the first one.
    create_key = models.UUIDField(unique=True, editable=False)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self) -> str:
        return self.name


class Membership(models.Model):
    """One person in one team."""

    team = models.ForeignKey(Team, on_delete=models.CASCADE, related_name="memberships")
    person = models.ForeignKey(Person, on_delete=models.CASCADE, related_name="memberships")
    joined_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints: ClassVar = [
            models.UniqueConstraint(fields=["team", "person"], name="one_membership_for_each_team"),
        ]

    def __str__(self) -> str:
        return f"{self.person_id} in {self.team_id}"

    @property
    def is_owner(self) -> bool:
        return self.team.owner_id == self.person_id

    @property
    def role(self) -> str:
        return "owner" if self.is_owner else "recruiter"


def invite_end() -> datetime:
    return timezone.now() + INVITE_LIFE


class MemberInvite(models.Model):
    """A link that lets one person join a team. The database holds only the hash of its secret."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    team = models.ForeignKey(Team, on_delete=models.CASCADE, related_name="member_invites")
    token_hash = models.CharField(max_length=64, unique=True)
    create_key = models.UUIDField(unique=True, editable=False)
    created_at = models.DateTimeField(auto_now_add=True)
    ends_at = models.DateTimeField(default=invite_end)
    used_at = models.DateTimeField(null=True, blank=True)

    def __str__(self) -> str:
        return f"invite to {self.team_id}"


def lock_teams_of(person: Person) -> None:
    """For a write that takes a person out of all teams. Each write to a team locks the team
    first, so the two cannot block each other."""
    teams = Team.objects.filter(memberships__person=person).order_by("id")
    list(teams.select_for_update(of=("self",)))
