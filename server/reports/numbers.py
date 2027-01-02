"""Makes the report of an interview that is over: all scores and all quotes, in one step and without
a model. So a person sees them also when every AI service is down."""

from collections import defaultdict
from typing import Any

from interviews.coding import lines_of
from interviews.models import Interview, Question, Turn
from interviews.rules import places
from reports.models import Evidence, QuestionResult, Report, SkillResult
from reports.rules import Judged, NoScore, Scored, mean, score_question


def make(interview: Interview) -> Report:
    """Call it in the transaction that ends the interview. A second call changes nothing."""
    report, is_new = Report.objects.get_or_create(interview=interview)
    if not is_new:
        return report
    turns: dict[int, list[Turn]] = defaultdict(list)
    for turn in interview.turns.select_related("question").order_by("number"):
        turns[turn.question.position].append(turn)
    by_skill: dict[str, list[QuestionResult]] = {}
    for question in interview.questions.filter(parent=None).order_by("position"):
        result = _result(question, turns[question.position])
        by_skill.setdefault(question.skill, []).append(result)
    for position, (skill, results) in enumerate(by_skill.items(), 1):
        scores = [one.score for one in results if one.score is not None]
        row = SkillResult.objects.create(
            report=report,
            position=position,
            skill=skill,
            score=mean(scores) if scores else None,
            no_score="" if scores else _first_reason(results),
        )
        for result in results:
            result.skill = row
            result.save()
            Evidence.objects.bulk_create(_evidence(result, turns[result.question.position]))
    return report


def _first_reason(results: list[QuestionResult]) -> str:
    reasons: list[NoScore] = ["not_judged", "not_answered", "not_asked"]
    found = {one.no_score for one in results}
    return next(one for one in reasons if one in found)


def _result(question: Question, turns: list[Turn]) -> QuestionResult:
    # The interview can end before a model read the last answer. That answer counts for nothing:
    # a 0 would say something about the person that nobody checked.
    judged = [turn for turn in turns if turn.judged]
    if not judged:
        answered = any(turn.answered_at for turn in turns)
        reason: NoScore = "not_judged" if answered else "not_answered" if turns else "not_asked"
        return QuestionResult(question=question, no_score=reason)
    found: Scored = score_question(
        [_judged(turn) for turn in judged],
        len(question.points),
        [number for number, point in enumerate(question.points, 1) if point["why"]],
        has_harder=question.type != "coding",
    )
    return QuestionResult(
        question=question,
        score=found.score,
        basis=found.basis,
        false_turn=None if found.false_answer is None else judged[found.false_answer],
    )


def _judged(turn: Turn) -> Judged:
    return Judged(
        shown=frozenset(one["point"] for one in turn.shown),
        kind=turn.question.follow_up,
        # Without a model: a skip or 'I do not know'.
        answered=turn.judge_model != "",
        on_topic=turn.on_topic,
        false_claim=turn.false_claim,
        depth=turn.depth,  # type: ignore[arg-type]
    )


def quote(turn: Turn, sentence: int) -> str:
    start, end = places(turn.answer)[sentence - 1]
    return turn.answer[start:end]


def _evidence(result: QuestionResult, turns: list[Turn]) -> list[Evidence]:
    rows: dict[tuple[bool, int], Evidence] = {}
    for turn in turns:
        of_harder = turn.question.follow_up == "harder"
        for one in turn.shown:
            row = Evidence(
                result=result,
                point=one["point"],
                of_harder=of_harder,
                turn=turn,
                **_proof(turn, one),
            )
            rows.setdefault((of_harder, one["point"]), row)
    return list(rows.values())


def _proof(turn: Turn, one: dict[str, Any]) -> dict[str, Any]:
    if sentence := one.get("sentence"):
        return {"sentence": sentence, "quote": quote(turn, sentence)}
    if lines := one.get("lines"):
        code = lines_of(turn.snapshot.code, *lines)
        return {
            "snapshot": turn.snapshot,
            "first_line": lines[0],
            "last_line": lines[1],
            "quote": code,
        }
    return {"snapshot": turn.snapshot}  # A test result.
