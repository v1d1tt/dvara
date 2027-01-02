import uuid
from typing import ClassVar

from django.db import models
from django.db.models import Q

from accounts.models import Person
from teams.models import Team


def empty_guide() -> dict[str, object]:
    return {"skills": []}


MOST_OPENINGS = 100  # In one team.


class Opening(models.Model):
    """A job that a team wants to fill, with its guide.

    The guide and `locked_at` cannot change once `locked_at` is set: a trigger in the database
    refuses it (migration 0002), also for SQL that does not come from this code.
    """

    class State(models.TextChoices):
        OPEN = "open"
        CLOSED = "closed"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    team = models.ForeignKey(Team, on_delete=models.CASCADE, related_name="openings")
    title = models.CharField(max_length=120)
    description = models.TextField(blank=True)
    contact_line = models.CharField(max_length=200, blank=True)
    next_steps = models.TextField(blank=True)
    # If the candidate is asked for the camera check. The candidate still chooses.
    camera = models.BooleanField(default=False)
    state = models.CharField(max_length=6, choices=State, default=State.OPEN)
    # Checked JSON: hiring/guide.py holds its form.
    guide = models.JSONField(default=empty_guide)

    # Two members must not overwrite each other. A save names the version that it began with.
    # The details and the guide have one each, so that closing an opening disturbs no editor.
    version = models.PositiveIntegerField(default=1)
    saved_by = models.ForeignKey(Person, null=True, on_delete=models.SET_NULL, related_name="+")
    saved_at = models.DateTimeField(null=True, blank=True)
    guide_version = models.PositiveIntegerField(default=1)
    guide_saved_by = models.ForeignKey(
        Person, null=True, on_delete=models.SET_NULL, related_name="+"
    )
    guide_saved_at = models.DateTimeField(null=True, blank=True)

    # Set with the first invite. From then on the guide stays.
    locked_at = models.DateTimeField(null=True, blank=True)
    # The page makes this key once. The same call a second time finds the first opening.
    create_key = models.UUIDField(editable=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints: ClassVar = [
            models.UniqueConstraint(
                fields=["team", "create_key"], name="opening_is_made_once_per_key"
            ),
            models.CheckConstraint(
                condition=Q(state__in=["open", "closed"]), name="opening_is_open_or_closed"
            ),
        ]
        indexes: ClassVar = [
            models.Index(fields=["team", "-created_at"], name="openings_of_a_team"),
        ]

    def __str__(self) -> str:
        return str(self.id)
