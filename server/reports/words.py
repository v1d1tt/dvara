"""What the writer gets about one skill, and where its words go."""

from collections.abc import Callable

from ai.writer import Asked, Skill, Written
from interviews.coding import problem_text
from interviews.hide import Seen
from interviews.models import Question, Turn
from interviews.rules import OWN_WORK
from reports.models import QuestionResult, SkillResult


def about(skill: SkillResult, seen: Callable[[str], Seen]) -> Skill:
    """`seen` gives an answer as the models may see it."""
    assert skill.score is not None  # noqa: S101  Nobody writes about a skill without a score.
    return Skill(skill.skill, skill.score, [_asked(one, seen) for one in _with_a_score(skill)])


def save(skill: SkillResult, written: Written) -> None:
    for result, answer in zip(_with_a_score(skill), written.better_answers, strict=True):
        result.better_answer = answer
        result.save(update_fields=["better_answer"])
    skill.reason, skill.next_step = written.reason, written.next_step
    skill.writer_model, skill.units = written.model, written.units
    skill.save(update_fields=["reason", "next_step", "writer_model", "units"])


def _with_a_score(skill: SkillResult) -> list[QuestionResult]:
    results = skill.questions.filter(score__isnull=False)
    return list(results.select_related("question", "false_turn").order_by("question__position"))


def _asked(result: QuestionResult, seen: Callable[[str], Seen]) -> Asked:
    main = result.question
    evidence = result.evidence.filter(of_harder=False)
    shown = set(evidence.values_list("point", flat=True))
    said = set(evidence.filter(sentence__isnull=False).values_list("point", flat=True))
    turns = Turn.objects.filter(
        interview=main.interview_id, question__position=main.position, judged=True
    )
    false = result.false_turn
    return Asked(
        question=main.text,
        reference=_reference(main),
        explained=[one["text"] for n, one in enumerate(main.points, 1) if n in said],
        missing=[one["text"] for n, one in enumerate(main.points, 1) if n not in shown],
        talk=[
            (turn.question.text, seen(turn.answer).text)
            for turn in turns.select_related("question").order_by("number")
        ],
        false_claim=false is not None,
        false_sentence=seen(false.answer).sentences[false.false_sentence - 1]
        if false and false.false_sentence
        else "",
        own_work=main.type in OWN_WORK,
        in_code=[one["text"] for n, one in enumerate(main.points, 1) if n in shown - said],
    )


def _reference(main: Question) -> str:
    """The question of a coding phase is the same for each problem. So the problem comes too."""
    if main.type != "coding":
        return main.reference
    problem = problem_text(main.interview.task)
    return f"The coding problem: {problem}\n\nAbout this question: {main.reference}"
