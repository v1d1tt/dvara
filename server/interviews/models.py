import uuid
from typing import ClassVar

from django.db import models
from django.db.models import Q

from accounts.models import Person


class Interview(models.Model):
    """One session. Its state is decided in `steps.py` and nowhere else."""

    class State(models.TextChoices):
        READY = "ready"
        LISTENING = "listening"  # The newest turn waits for an answer.
        THINKING = "thinking"  # The newest turn has an answer, and a task works on it.
        FINISHING = "finishing"  # No more answers. The scores are there, and the writer works.
        SCORED = "scored"  # The report is complete.

    OVER = (State.FINISHING, State.SCORED)

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    # Empty for a visitor or a candidate: then the cookie of one browser opens it.
    person = models.ForeignKey(
        Person, null=True, on_delete=models.CASCADE, related_name="interviews"
    )
    cookie_hash = models.CharField(max_length=64, null=True, unique=True)  # noqa: DJ001  Two empty ones differ.
    # Only for an interview of a team: of a candidate, or the test run of a member.
    opening = models.ForeignKey(
        "hiring.Opening", null=True, on_delete=models.CASCADE, related_name="interviews"
    )
    # Only for a candidate.
    invite = models.OneToOneField(
        "hiring.Invite", null=True, on_delete=models.CASCADE, related_name="interview"
    )
    # Percent. It is in `seconds_limit` already, and it makes the limits of one answer longer.
    extra_time = models.PositiveSmallIntegerField(default=0, db_default=0)
    # The page makes it once, so sending 'create' twice makes one interview.
    create_key = models.UUIDField()
    mode = models.CharField(max_length=10)
    type = models.CharField(max_length=12)
    length = models.CharField(max_length=5)
    # If the person pays for the models at OpenRouter. Else the free units of the day.
    own_account = models.BooleanField(default=False, db_default=False)
    state = models.CharField(max_length=10, choices=State, default=State.READY)
    # Empty until the end: all_questions, time, person, end_date or stopped.
    end_reason = models.CharField(max_length=13, blank=True)
    # The task that writes the questions of this interview at the start. Only the newest claim may
    # save them. The state stays `ready` until they are there.
    writing_claim = models.UUIDField(null=True, blank=True)
    writing_since = models.DateTimeField(null=True, blank=True)
    seconds_limit = models.PositiveIntegerField()
    seconds_used = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    # After this moment nobody can start it or go on. Each answer moves it.
    ends_at = models.DateTimeField()
    ended_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints: ClassVar = [
            models.CheckConstraint(
                condition=Q(person=None, cookie_hash__isnull=False)
                | Q(person__isnull=False, cookie_hash=None),
                name="interview_has_one_holder",
            ),
            models.CheckConstraint(
                condition=Q(
                    mode="candidate", person=None, opening__isnull=False, invite__isnull=False
                )
                | Q(mode="test_run", person__isnull=False, opening__isnull=False, invite=None)
                | ~Q(mode__in=["candidate", "test_run"]) & Q(opening=None, invite=None),
                name="interview_of_a_team_has_its_opening",
            ),
            models.UniqueConstraint(
                fields=["person", "create_key"], name="interview_is_made_once_per_key"
            ),
            models.CheckConstraint(
                condition=Q(state__in=["finishing", "scored"], ended_at__isnull=False)
                & ~Q(end_reason="")
                | Q(state__in=["ready", "listening", "thinking"], ended_at=None, end_reason=""),
                name="interview_ends_with_a_reason",
            ),
        ]
        indexes: ClassVar = [
            models.Index(fields=["person", "-created_at"], name="interviews_of_a_person"),
        ]

    def __str__(self) -> str:
        return str(self.id)


class Question(models.Model):
    """A main question of the outline, or a follow-up. It holds a copy of every text that it needs,
    so a later change of a card does not change an old interview."""

    interview = models.ForeignKey(Interview, on_delete=models.CASCADE, related_name="questions")
    # The place of the main question in the outline, from 1. A follow-up has the place of its
    # main question.
    position = models.PositiveSmallIntegerField()
    parent = models.ForeignKey(
        "self", null=True, blank=True, on_delete=models.CASCADE, related_name="follow_ups"
    )
    # Empty for a main question: harder, missing_point or easier.
    follow_up = models.CharField(max_length=13, blank=True)
    # The point that a `missing_point` follow-up asks for.
    point = models.PositiveSmallIntegerField(null=True, blank=True)
    # concepts, cv, behavioural or coding. For cv and behavioural the person tells about their own
    # work, and only they know it. So the judge and the writer get other rules.
    type = models.CharField(max_length=12, default="concepts", db_default="concepts")
    topic = models.CharField(max_length=80)
    skill = models.CharField(max_length=80)
    # Only for coding: understand, approach, code, test or cost.
    phase = models.CharField(max_length=10, blank=True, db_default="")
    # Empty until the start, for a question that is written for this person.
    text = models.TextField(blank=True)
    # Only a main question has the rest. Each point: text, ask, why. A point with `fact`, which is
    # visible or hidden, comes from test results.
    reference = models.TextField(blank=True)
    points = models.JSONField(default=list, blank=True)
    # question, reference, points
    harder = models.JSONField(default=dict, blank=True)
    # question, points (the numbers of the main points that it leads to)
    easier = models.JSONField(default=dict, blank=True)

    class Meta:
        constraints: ClassVar = [
            models.UniqueConstraint(
                fields=["interview", "position"],
                condition=Q(parent=None),
                name="one_main_question_per_position",
            ),
            models.CheckConstraint(
                condition=Q(parent=None, follow_up="") | Q(parent__isnull=False) & ~Q(follow_up=""),
                name="only_a_follow_up_has_a_parent",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.topic} {self.follow_up}".strip()


class Turn(models.Model):
    """One question together with its answer. The row exists from the moment of the question."""

    interview = models.ForeignKey(Interview, on_delete=models.CASCADE, related_name="turns")
    number = models.PositiveSmallIntegerField()
    question = models.OneToOneField(Question, on_delete=models.CASCADE, related_name="turn")
    # One short sentence before the question.
    bridge = models.CharField(max_length=300, blank=True)
    hint = models.TextField(blank=True)
    asked_at = models.DateTimeField()

    answered_at = models.DateTimeField(null=True, blank=True)
    answer = models.TextField(blank=True)
    skipped = models.BooleanField(default=False)
    # The signals, as the page counted them.
    away_times = models.PositiveIntegerField(default=0)
    away_seconds = models.PositiveIntegerField(default=0)
    pasted_characters = models.PositiveIntegerField(default=0)
    first_character_seconds = models.PositiveIntegerField(null=True, blank=True)

    # The task that works on this answer. Only the newest claim may write.
    claim = models.UUIDField(null=True, blank=True)
    claimed_at = models.DateTimeField(null=True, blank=True)
    # No judge answered. The person can try again at once.
    failed = models.BooleanField(default=False)
    # Why the own account did not answer, if we know it: removed, refused or no_money.
    failed_why = models.CharField(max_length=8, blank=True, db_default="")

    judged = models.BooleanField(default=False)
    # Which sentence of this answer shows which point: [{"point": 1, "sentence": 2}]. For the
    # answer to a harder question the numbers are those of its own points. In a coding interview
    # also lines of the snapshot, {"point": 1, "lines": [4, 9]}, or {"point": 1, "tests": true}.
    shown = models.JSONField(default=list, blank=True)
    # Where the code deals with a point that is not shown: [{"point": 3, "lines": [4, 9]}]. The
    # follow-up can name these lines.
    near = models.JSONField(default=list, blank=True, db_default=[])
    false_claim = models.BooleanField(default=False)
    false_sentence = models.PositiveSmallIntegerField(null=True, blank=True)
    # If the answer is about the topic of the question. Null: no model was asked.
    on_topic = models.BooleanField(null=True)
    # The level of the main question after this answer, or of the harder question. Empty after
    # a skip.
    depth = models.CharField(max_length=7, blank=True)
    judge_model = models.CharField(max_length=80, blank=True)
    units = models.FloatField(default=0)

    class Meta:
        constraints: ClassVar = [
            models.UniqueConstraint(
                fields=["interview", "number"], name="one_turn_per_number_in_an_interview"
            ),
        ]

    def __str__(self) -> str:
        return f"{self.interview_id} {self.number}"


class CodingTask(models.Model):
    """The problem of a coding interview, as a copy, and the code that the person has now."""

    interview = models.OneToOneField(Interview, on_delete=models.CASCADE, related_name="task")
    # title, statement, input, output, limits
    text = models.JSONField()
    # Each test: input, output, visible. The visible ones are first.
    tests = models.JSONField()
    starters = models.JSONField()
    # Each save adds one. A tab that began with an older state must not write over a newer one.
    version = models.PositiveIntegerField(default=0)
    # Empty until the person chooses it: cpp, python or javascript.
    language = models.CharField(max_length=10, blank=True)
    # The code for each language that the person used.
    codes = models.JSONField(default=dict, blank=True)
    # One true or false for each test, in order, for exactly this code. Empty: not run. The
    # hidden ones are missing when only the visible ones ran.
    passed = models.JSONField(default=list, blank=True)

    def __str__(self) -> str:
        return str(self.interview_id)

    @property
    def code(self) -> str:
        code: str = self.codes.get(self.language, "")
        return code


class CodeSnapshot(models.Model):
    """The code at the moment of an answer or of a run of the tests. It never changes, so the
    evidence of an answer stays when the person writes on."""

    task = models.ForeignKey(CodingTask, on_delete=models.CASCADE, related_name="snapshots")
    # The answer that came with it. Empty: only a run.
    turn = models.OneToOneField(
        Turn, null=True, blank=True, on_delete=models.CASCADE, related_name="snapshot"
    )
    language = models.CharField(max_length=10)
    code = models.TextField()
    passed = models.JSONField(default=list, blank=True)
    # Who ran the tests. `person`: their own browser, and nobody checked it.
    checked_by = models.CharField(max_length=10, default="person")
    made_at = models.DateTimeField(auto_now_add=True)

    def __str__(self) -> str:
        return f"{self.task_id} {self.language}"


class SpeechPiece(models.Model):
    """The text of one spoken part of an answer, as the listener heard it. The person can correct
    the words before sending, and `Turn.answer` holds what was sent. The sound is never saved."""

    turn = models.ForeignKey(Turn, on_delete=models.CASCADE, related_name="pieces")
    # The page counts the pieces of a turn. The order of the numbers is the order of the words.
    number = models.PositiveSmallIntegerField()
    # Null while the listener works on it.
    text = models.TextField(null=True)  # noqa: DJ001
    seconds = models.FloatField()
    claim = models.UUIDField()
    claimed_at = models.DateTimeField()
    model = models.CharField(max_length=80, blank=True)
    units = models.FloatField(default=0)

    class Meta:
        constraints: ClassVar = [
            models.UniqueConstraint(
                fields=["turn", "number"], name="one_speech_piece_per_number_in_a_turn"
            ),
        ]

    def __str__(self) -> str:
        return f"{self.turn_id} {self.number}"
