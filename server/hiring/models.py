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


MOST_CANDIDATES = 500  # In one opening.
MOST_ATTEMPTS = 10


class Candidate(models.Model):
    """Somebody whom a team invites. After a decline only this row stays, with the label that the
    team wrote and the day.

    Every write to a candidate or an invite holds the lock of the team. So two of them never meet.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    opening = models.ForeignKey(Opening, on_delete=models.CASCADE, related_name="candidates")
    # The words of the team, for example a name or a number of its own. The candidate never sees it.
    label = models.CharField(max_length=80)
    declined_on = models.DateField(null=True, blank=True)
    create_key = models.UUIDField(editable=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints: ClassVar = [
            models.UniqueConstraint(
                fields=["opening", "create_key"], name="candidate_is_made_once_per_key"
            ),
        ]

    def __str__(self) -> str:
        return str(self.id)


class Invite(models.Model):
    """One link, and the one attempt that it opens. `interviews.Interview.invite` is the
    interview, from the moment of the consent."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    candidate = models.ForeignKey(Candidate, on_delete=models.CASCADE, related_name="invites")
    attempt = models.PositiveSmallIntegerField(default=1)
    # Why there is one more attempt. Empty for the first one.
    reason = models.CharField(max_length=200, blank=True)
    # SHA-256 of the token in the link. The token itself is never saved.
    token_hash = models.CharField(max_length=64, unique=True)
    create_key = models.UUIDField(editable=False)
    ends_at = models.DateTimeField()
    # The last day on which the link got one more day, because no units were left.
    moved_on = models.DateField(null=True, blank=True)
    extra_time = models.PositiveSmallIntegerField(default=0)  # Percent.
    stopped_at = models.DateTimeField(null=True, blank=True)
    opened_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    # What the candidate gave. `consent_version` names a file in `hiring/consent`.
    name = models.CharField(max_length=80, blank=True)
    consent_version = models.CharField(max_length=10, blank=True)
    consented_at = models.DateTimeField(null=True, blank=True)
    cv_text = models.TextField(blank=True)

    class Meta:
        constraints: ClassVar = [
            models.UniqueConstraint(fields=["candidate", "attempt"], name="one_invite_per_attempt"),
            models.UniqueConstraint(
                fields=["candidate", "create_key"], name="attempt_is_made_once_per_key"
            ),
            models.CheckConstraint(
                condition=Q(extra_time__in=[0, 25, 50, 100]), name="extra_time_is_a_known_part"
            ),
            models.CheckConstraint(
                condition=Q(consented_at=None, consent_version="", name="", cv_text="")
                | Q(consented_at__isnull=False) & ~Q(consent_version="") & ~Q(name=""),
                name="nothing_is_saved_before_the_consent",
            ),
        ]

    def __str__(self) -> str:
        return str(self.id)
