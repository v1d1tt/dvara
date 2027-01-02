from typing import ClassVar

from django.db import models
from django.db.models import Q

from interviews.models import Interview


class Used(models.Model):
    """The units that one group of people really used on one day. The day is the UTC day."""

    day = models.DateField()
    group = models.CharField(max_length=10)
    units = models.FloatField(default=0)

    class Meta:
        constraints: ClassVar = [
            models.UniqueConstraint(fields=["day", "group"], name="one_sum_per_day_and_group"),
        ]

    def __str__(self) -> str:
        return f"{self.day} {self.group}"


class Reservation(models.Model):
    """The units that are put aside for one running interview. An interview with an own account
    has none, and the row goes at the end of the interview."""

    interview = models.OneToOneField(Interview, on_delete=models.CASCADE, primary_key=True)
    group = models.CharField(max_length=10)
    amount = models.FloatField()
    # What this interview used so far, on all days.
    used = models.FloatField(default=0)
    # After this moment the units are free for others again.
    lives_until = models.DateTimeField()

    def __str__(self) -> str:
        return str(self.interview_id)


class Start(models.Model):
    """One started interview or draft of a guide of today. It stays when the interview or the
    account is deleted, so that nobody gets a new day in this way. So it holds no link, only keyed
    hashes. For a draft, `interview` is the mark of the draft."""

    day = models.DateField()
    # Of the email of a person, or of the network address of a visitor.
    who = models.CharField(max_length=64)
    kind = models.CharField(max_length=9)
    interview = models.CharField(max_length=64, unique=True)  # A keyed hash too.

    class Meta:
        indexes: ClassVar = [models.Index(fields=["who", "day"], name="starts_of_a_day")]

    def __str__(self) -> str:
        return f"{self.day} {self.kind}"


class Count(models.Model):
    """The calls of one caller in one minute. The key holds a keyed hash of the caller."""

    key = models.CharField(max_length=80)
    minute = models.DateTimeField()
    calls = models.PositiveIntegerField()

    class Meta:
        constraints: ClassVar = [
            models.UniqueConstraint(fields=["key", "minute"], name="one_count_per_minute"),
        ]

    def __str__(self) -> str:
        return self.key


class ModelState(models.Model):
    """What we know about one model. Never a text that it got or wrote."""

    model = models.CharField(max_length=80, primary_key=True)
    # Failures since the last success. From the third one on, other models go first for a while.
    failures = models.PositiveIntegerField(default=0)
    failed_at = models.DateTimeField(null=True, blank=True)
    # The last test of the daily job, and how long the answer took. Empty: no answer.
    checked_at = models.DateTimeField(null=True, blank=True)
    check_ms = models.PositiveIntegerField(null=True, blank=True)

    class Meta:
        constraints: ClassVar = [
            models.CheckConstraint(
                condition=Q(failures=0) | Q(failed_at__isnull=False),
                name="a_failure_has_a_time",
            ),
        ]

    def __str__(self) -> str:
        return self.model
