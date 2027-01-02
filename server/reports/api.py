from datetime import datetime
from typing import Literal
from uuid import UUID

from django.db.models import Prefetch
from ninja import Router, Schema

from config.access import HolderRequest, holder_but_no_candidate, read
from config.problems import Problem
from interviews.api import State, state_now
from interviews.models import Interview, Turn
from interviews.rules import EndReason, places
from interviews.steps import report_waits
from reports.models import Evidence, QuestionResult, Report, SkillResult

router = Router(tags=["reports"])


class QuoteOut(Schema):
    """Words of the person, copied from the saved answer."""

    turn: int
    # None: the judge did not say which sentence it is. Then the text is empty.
    sentence: int | None
    text: str


class PointOut(Schema):
    text: str
    # None: the person did not explain this point.
    quote: QuoteOut | None


class HarderOut(Schema):
    question: str
    points: list[PointOut]


class QuestionResultOut(Schema):
    position: int
    question: str
    score: int | None
    no_score: Literal["", "not_asked", "not_answered", "not_judged"]
    # The line of the rule that gave the number, before a false claim took one point.
    basis: Literal[
        "", "no_answer", "off_topic", "on_topic", "less_than_half", "half", "most", "all"
    ]
    points: list[PointOut]
    # Only when the interviewer asked the harder question.
    harder: HarderOut | None
    # It stays when no later answer corrected it.
    false_claim: QuoteOut | None
    hint: bool
    skipped: bool
    # Empty until the writer is done, and always for a visitor.
    better_answer: str


class SkillResultOut(Schema):
    skill: str
    score: int | None
    no_score: Literal["", "not_asked", "not_answered", "not_judged"]
    # Empty until the writer is done, and always for a visitor.
    reason: str
    next_step: str
    questions: list[QuestionResultOut]


class PartOut(Schema):
    """All parts of an answer, one after the other, are the saved answer."""

    # The number of the sentence. None: only space between two sentences, or the end of a very
    # long answer that no judge read.
    sentence: int | None
    text: str


class SpokenOut(Schema):
    """One question with its answer."""

    number: int
    position: int
    follow_up: Literal["", "missing_point", "easier", "harder"]
    skill: str
    bridge: str
    question: str
    hint: str
    answer: list[PartOut]
    skipped: bool
    answered: bool
    judged: bool
    # How deep the answer was. Empty: no answer, or no judge read it.
    depth: Literal["", "surface", "partial", "deep"]


class ReportOut(Schema):
    state: State
    end_reason: EndReason | None
    created_at: datetime
    ended_at: datetime | None
    seconds_used: int
    minutes: int
    own_account: bool
    # If the writer explains this report. A visitor gets the scores and the quotes alone.
    has_writer: bool
    # Words are missing and nobody writes them. The page can ask for them with `continue`.
    can_go_on: bool
    failed: bool
    own_account_problem: Literal["", "removed", "refused", "no_money"]
    # Empty only in the moment before the numbers are made.
    skills: list[SkillResultOut]
    turns: list[SpokenOut]


@router.get("/{uuid:interview}/report", auth=read(holder_but_no_candidate), response=ReportOut)
def show_report(request: HolderRequest, interview: UUID) -> ReportOut:
    found = Interview.objects.filter(id=interview).first()
    if found is None:  # Deleted in this moment.
        raise Problem(404, "not_found")
    state, end_reason = state_now(found)
    if state not in Interview.OVER:
        raise Problem(409, "not_over")
    report = Report.objects.filter(interview=found).first()
    turns = list(found.turns.select_related("question").order_by("number"))
    return ReportOut(
        state=state,
        end_reason=end_reason,
        created_at=found.created_at,
        ended_at=found.ended_at,
        seconds_used=found.seconds_used,
        minutes=found.seconds_limit // 60,
        own_account=found.own_account,
        has_writer=found.mode != "trial",
        can_go_on=state == "finishing" and report_waits(report),
        failed=report is not None and report.failed,
        own_account_problem=report.failed_why if report else "",  # type: ignore[arg-type]
        skills=[_skill(one, turns) for one in _skills(report)] if report else [],
        turns=[_spoken(turn) for turn in turns],
    )


def _skills(report: Report) -> list[SkillResult]:
    quotes = Prefetch("evidence", Evidence.objects.select_related("turn").order_by("point"))
    questions = QuestionResult.objects.select_related("question", "false_turn")
    questions = questions.prefetch_related(quotes).order_by("question__position")
    return list(
        report.skills.prefetch_related(Prefetch("questions", questions)).order_by("position")
    )


def _skill(row: SkillResult, turns: list[Turn]) -> SkillResultOut:
    return SkillResultOut(
        skill=row.skill,
        score=row.score,
        no_score=row.no_score,  # type: ignore[arg-type]
        reason=row.reason,
        next_step=row.next_step,
        questions=[_question(one, turns) for one in row.questions.all()],
    )


def _question(row: QuestionResult, turns: list[Turn]) -> QuestionResultOut:
    main = row.question
    mine = [turn for turn in turns if turn.question.position == main.position]
    harder = next((turn for turn in mine if turn.question.follow_up == "harder"), None)
    return QuestionResultOut(
        position=main.position,
        # A question that was not asked stays a secret: it can come in the next interview.
        question=main.text if mine else "",
        score=row.score,
        no_score=row.no_score,  # type: ignore[arg-type]
        basis=row.basis,  # type: ignore[arg-type]
        points=_points(row, [one["text"] for one in main.points], False)
        if row.score is not None
        else [],
        harder=HarderOut(
            question=harder.question.text, points=_points(row, main.harder["points"], True)
        )
        if harder and harder.judged
        else None,
        false_claim=_false_claim(row.false_turn) if row.false_turn else None,
        hint=any(turn.hint for turn in mine),
        skipped=any(turn.skipped for turn in mine),
        better_answer=row.better_answer,
    )


def _points(row: QuestionResult, points: list[str], of_harder: bool) -> list[PointOut]:
    quotes = {
        one.point: QuoteOut(turn=one.turn.number, sentence=one.sentence, text=one.quote)
        for one in row.evidence.all()
        if one.of_harder == of_harder
    }
    return [PointOut(text=point, quote=quotes.get(n)) for n, point in enumerate(points, 1)]


def _false_claim(turn: Turn) -> QuoteOut:
    number = turn.false_sentence
    text = ""
    if number:
        start, end = places(turn.answer)[number - 1]
        text = turn.answer[start:end]
    return QuoteOut(turn=turn.number, sentence=number, text=text)


def _spoken(turn: Turn) -> SpokenOut:
    question = turn.question
    return SpokenOut(
        number=turn.number,
        position=question.position,
        follow_up=question.follow_up,  # type: ignore[arg-type]
        skill=question.skill,
        bridge=turn.bridge,
        question=question.text,
        hint=turn.hint,
        answer=parts(turn.answer),
        skipped=turn.skipped,
        answered=turn.answered_at is not None,
        judged=turn.judged,
        depth=turn.depth if turn.judge_model else "",  # type: ignore[arg-type]
    )


def parts(answer: str) -> list[PartOut]:
    found: list[PartOut] = []
    end = 0
    for number, (start, stop) in enumerate(places(answer), 1):
        if start > end:
            found.append(PartOut(sentence=None, text=answer[end:start]))
        found.append(PartOut(sentence=number, text=answer[start:stop]))
        end = stop
    if end < len(answer):
        found.append(PartOut(sentence=None, text=answer[end:]))
    return found
