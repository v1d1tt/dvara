from typing import ClassVar

from django.db import models
from django.db.models import F, Q

from interviews.models import CodeSnapshot, Interview, Question, Turn


class Report(models.Model):
    """What an interview showed. `numbers.py` makes all its rows in one step, without a model. Then
    the writer adds its words. The state of the interview says if they are all there."""

    interview = models.OneToOneField(Interview, on_delete=models.CASCADE, primary_key=True)
    made_at = models.DateTimeField(auto_now_add=True)
    # The task that writes the words. Only the newest claim may write.
    claim = models.UUIDField(null=True, blank=True)
    claimed_at = models.DateTimeField(null=True, blank=True)
    # The last try left a skill without words. The person can try again at once.
    failed = models.BooleanField(default=False)
    # Why the own account did not answer, if we know it: removed, refused or no_money.
    failed_why = models.CharField(max_length=8, blank=True)

    def __str__(self) -> str:
        return str(self.interview_id)


class SkillResult(models.Model):
    """One skill of an interview."""

    report = models.ForeignKey(Report, on_delete=models.CASCADE, related_name="skills")
    # The order of the skills, from 1.
    position = models.PositiveSmallIntegerField()
    skill = models.CharField(max_length=80)
    # The mean of its questions. No score: no question of it was answered and judged.
    score = models.PositiveSmallIntegerField(null=True)
    # Empty with a score. Else: not_asked, not_answered or not_judged.
    no_score = models.CharField(max_length=12, blank=True)
    # The words of the writer. Empty until they are there.
    reason = models.TextField(blank=True)
    next_step = models.TextField(blank=True)
    writer_model = models.CharField(max_length=80, blank=True)
    units = models.FloatField(default=0)

    class Meta:
        constraints: ClassVar = [
            models.UniqueConstraint(
                fields=["report", "skill"], name="one_result_per_skill_in_a_report"
            ),
            models.CheckConstraint(
                condition=Q(score__isnull=False, score__lte=5, no_score="")
                | Q(score=None) & ~Q(no_score=""),
                name="a_skill_has_a_score_or_a_reason",
            ),
        ]

    def __str__(self) -> str:
        return self.skill


class QuestionResult(models.Model):
    """One main question with its follow-ups."""

    skill = models.ForeignKey(SkillResult, on_delete=models.CASCADE, related_name="questions")
    question = models.OneToOneField(Question, on_delete=models.CASCADE, related_name="result")
    score = models.PositiveSmallIntegerField(null=True)
    no_score = models.CharField(max_length=12, blank=True)
    # The line of the rule that gave the number, see `rules.Basis`.
    basis = models.CharField(max_length=14, blank=True)
    # The answer whose false claim stays. It costs one point.
    false_turn = models.ForeignKey(Turn, null=True, on_delete=models.CASCADE, related_name="+")
    # From the writer.
    better_answer = models.TextField(blank=True)

    class Meta:
        constraints: ClassVar = [
            models.CheckConstraint(
                condition=Q(score__isnull=False, score__lte=5, no_score="") & ~Q(basis="")
                | Q(score=None, basis="") & ~Q(no_score=""),
                name="a_question_has_a_score_or_a_reason",
            ),
        ]

    def __str__(self) -> str:
        return str(self.question_id)


class Evidence(models.Model):
    """What shows one point: a sentence, lines of code or a test result. The quote is a copy of
    the saved answer or of the saved code, letter by letter. No model writes it."""

    result = models.ForeignKey(QuestionResult, on_delete=models.CASCADE, related_name="evidence")
    # The number of the point, from 1: of the main question, or of the harder one.
    point = models.PositiveSmallIntegerField()
    of_harder = models.BooleanField(default=False)
    turn = models.ForeignKey(Turn, on_delete=models.CASCADE, related_name="+")
    sentence = models.PositiveSmallIntegerField(null=True)
    # For lines of code and for a test result: the code at the moment of the answer.
    snapshot = models.ForeignKey(
        CodeSnapshot, null=True, on_delete=models.CASCADE, related_name="evidence"
    )
    # Empty for a test result.
    first_line = models.PositiveIntegerField(null=True)
    last_line = models.PositiveIntegerField(null=True)
    quote = models.TextField(blank=True)

    class Meta:
        constraints: ClassVar = [
            models.UniqueConstraint(
                fields=["result", "of_harder", "point"], name="one_quote_per_point"
            ),
            models.CheckConstraint(
                condition=Q(sentence__isnull=False, snapshot=None, first_line=None, last_line=None)
                | Q(sentence=None, snapshot__isnull=False)
                & (
                    Q(first_line=None, last_line=None)
                    | Q(first_line__gte=1, last_line__gte=F("first_line"))
                ),
                name="evidence_is_a_sentence_or_code",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.result_id} {self.point}"
