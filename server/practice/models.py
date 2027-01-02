"""What a student gives for the practice. The text of the CV, the text of the job and the code are
never saved: only the facts from them, each with the short piece that it comes from."""

import uuid
from typing import ClassVar

from django.db import models
from django.db.models import Q

from accounts.models import Person


class Profile(models.Model):
    """The plan of a person, and when they sent a CV and a job. No row: nothing was given yet."""

    person = models.OneToOneField(
        Person, primary_key=True, on_delete=models.CASCADE, related_name="profile"
    )
    interview_date = models.DateField(null=True, blank=True)
    # internship, graduate or experienced: the levels of `content/names.toml`.
    level = models.CharField(max_length=11, blank=True)
    minutes_per_day = models.PositiveSmallIntegerField(null=True, blank=True)
    # When the facts were found. Empty: there is no CV, or no job.
    cv_read_at = models.DateTimeField(null=True, blank=True)
    job_read_at = models.DateTimeField(null=True, blank=True)
    # The fields of our cards that the job needs, for example ["db", "py"].
    job_fields = models.JSONField(default=list, blank=True)

    def __str__(self) -> str:
        return str(self.person_id)


class Repo(models.Model):
    """A public repo that the browser of the person read. The code is not saved."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    person = models.ForeignKey(Person, on_delete=models.CASCADE, related_name="repos")
    name = models.CharField(max_length=140)  # owner/name, as GitHub writes it.
    commit = models.CharField(max_length=40)
    # The paths of the files that were sent.
    files = models.JSONField(default=list)
    read_at = models.DateTimeField()

    class Meta:
        constraints: ClassVar = [
            models.UniqueConstraint(fields=["person", "name"], name="a_repo_once_for_a_person"),
        ]

    def __str__(self) -> str:
        return self.name


class Fact(models.Model):
    """One short statement about the work of the person, or about the job that they want."""

    class Source(models.TextChoices):
        CV = "cv"
        REPO = "repo"
        JOB = "job"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    person = models.ForeignKey(Person, on_delete=models.CASCADE, related_name="facts")
    source = models.CharField(max_length=4, choices=Source)
    repo = models.ForeignKey(
        Repo, null=True, blank=True, on_delete=models.CASCADE, related_name="facts"
    )
    # Only for a fact about code: the file, and the lines around the quote.
    file = models.CharField(max_length=300, blank=True)
    piece = models.TextField(blank=True)
    # The project or the job in the CV that it is about. Empty: a fact about the person in general.
    subject = models.CharField(max_length=80, blank=True)
    # work, choice, code, result or need. Empty: the person wrote it, so it fits everywhere.
    kind = models.CharField(max_length=6, blank=True)
    text = models.CharField(max_length=300)
    # Copied from the source, letter by letter. Empty: the person wrote the fact.
    quote = models.CharField(max_length=300, blank=True)
    # The person wrote or changed it. Reading the source again does not touch it.
    by_person = models.BooleanField(default=False)
    position = models.PositiveSmallIntegerField(default=0)
    # When a question of an interview came from it the last time.
    asked_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints: ClassVar = [
            models.CheckConstraint(
                condition=Q(source="repo", repo__isnull=False) | ~Q(source="repo") & Q(repo=None),
                name="a_fact_from_code_has_a_repo",
            ),
        ]
        ordering: ClassVar = ["position", "id"]

    def __str__(self) -> str:
        return str(self.id)


def has_work(person: Person) -> bool:
    """If there is something that a question about a CV or a project can name."""
    return person.facts.exclude(source=Fact.Source.JOB).exists()
