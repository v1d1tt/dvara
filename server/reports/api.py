from collections import defaultdict
from datetime import datetime
from typing import Literal
from uuid import UUID

from django.db.models import Prefetch
from ninja import Router, Schema

from config.access import HolderRequest, holder_but_no_candidate, read
from config.problems import Problem
from interviews import coding
from interviews.api import State, state_now
from interviews.coding import Language
from interviews.models import CodeSnapshot, CodingTask, Interview, Turn
from interviews.rules import EndReason, Type, places
from interviews.steps import report_waits
from reports.models import Evidence, QuestionResult, Report, SkillResult

router = Router(tags=["reports"])


class QuoteOut(Schema):
    """Words of the person, copied from the saved answer."""

    turn: int
    # None: the judge did not say which sentence it is. Then the text is empty.
    sentence: int | None
    text: str


class LinesOut(Schema):
    """Lines of the code at the moment of an answer, copied from the snapshot."""

    turn: int
    first_line: int
    last_line: int
    text: str


class TestsOut(Schema):
    """What the browser of the person said about the tests."""

    visible_passed: int
    visible: int
    hidden_passed: int
    # 0: the hidden tests did not run on this code.
    hidden: int


class PointOut(Schema):
    text: str
    # None: no sentence shows this point.
    quote: QuoteOut | None
    # Only for coding: lines or a test result can show it too.
    lines: LinesOut | None = None
    by_tests: bool = False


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
        "",
        "no_answer",
        "off_topic",
        "on_topic",
        "less_than_half",
        "half",
        "most",
        "all",
        "most_points",
        "all_points",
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
    # Only for the phase 'code': the last tests, so a wrong program stands next to its score.
    tests: TestsOut | None = None


class PartOut(Schema):
    """All parts of an answer, one after the other, are the saved answer."""

    # The number of the sentence. None: only space between two sentences, or the end of a very
    # long answer that no judge read.
    sentence: int | None
    text: str


class MarkOut(Schema):
    """Lines that show a point."""

    first_line: int
    last_line: int
    point: str


class CodeOut(Schema):
    """The code at the moment of one answer."""

    language: Language
    code: str
    marks: list[MarkOut]
    # None: no test ran on exactly this code.
    tests: TestsOut | None


class ProblemOut(Schema):
    title: str
    statement: str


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
    # None: no code yet, or the same code as with the answer before.
    code: CodeOut | None
    # How deep the answer was. Empty: no answer, or no judge read it.
    depth: Literal["", "surface", "partial", "deep"]


class ReportOut(Schema):
    # 'guide': a test run of a team.
    type: Type | Literal["guide"]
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
    # Only for coding.
    problem: ProblemOut | None


@router.get("/{uuid:interview}/report", auth=read(holder_but_no_candidate), response=ReportOut)
def show_report(request: HolderRequest, interview: UUID) -> ReportOut:
    found = Interview.objects.filter(id=interview).first()
    if found is None:  # Deleted in this moment.
        raise Problem(404, "not_found")
    state, end_reason = state_now(found)
    if state not in Interview.OVER:
        raise Problem(409, "not_over")
    report = Report.objects.filter(interview=found).first()
    turns = list(found.turns.select_related("question", "snapshot__task").order_by("number"))
    task = CodingTask.objects.filter(interview=found).first()
    return ReportOut(
        type=found.type,  # type: ignore[arg-type]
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
        turns=[_spoken(turn, code) for turn, code in zip(turns, _codes(turns), strict=True)],
        problem=ProblemOut(title=task.text["title"], statement=task.text["statement"])
        if task
        else None,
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
        tests=_last_tests(turns)
        if any(one.question.phase == "code" for one in row.questions.all())
        else None,
    )


def _last_tests(turns: list[Turn]) -> TestsOut | None:
    """Of the newest tested code. The hidden tests count also when the visible ones ran again."""
    found = [turn.snapshot for turn in turns if hasattr(turn, "snapshot") and turn.snapshot.passed]
    if not found:
        return None
    newest = found[-1]
    same = [one for one in found if (one.language, one.code) == (newest.language, newest.code)]
    return _tests(max(reversed(same), key=lambda one: len(one.passed)))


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
    found = {one.point: one for one in row.evidence.all() if one.of_harder == of_harder}
    return [_point(point, found.get(n)) for n, point in enumerate(points, 1)]


def _point(text: str, one: Evidence | None) -> PointOut:
    if one is None:
        return PointOut(text=text, quote=None)
    turn = one.turn.number
    if one.sentence:
        return PointOut(text=text, quote=QuoteOut(turn=turn, sentence=one.sentence, text=one.quote))
    if one.first_line and one.last_line:
        lines = LinesOut(
            turn=turn, first_line=one.first_line, last_line=one.last_line, text=one.quote
        )
        return PointOut(text=text, quote=None, lines=lines)
    return PointOut(text=text, quote=None, by_tests=True)


def _codes(turns: list[Turn]) -> list[CodeOut | None]:
    """The code of each answer, when it is new or when its lines prove something."""
    marks: dict[int, list[MarkOut]] = defaultdict(list)
    rows = Evidence.objects.filter(turn__in=turns, first_line__isnull=False)
    for one in rows.select_related("result__question").order_by("first_line", "point"):
        point = one.result.question.points[one.point - 1]["text"]
        marks[one.turn_id].append(
            MarkOut(first_line=one.first_line or 0, last_line=one.last_line or 0, point=point)
        )
    found: list[CodeOut | None] = []
    before: tuple[str, str, list[bool]] = ("", "", [])
    for turn in turns:
        snapshot: CodeSnapshot | None = getattr(turn, "snapshot", None)
        now = (snapshot.language, snapshot.code, snapshot.passed) if snapshot else before
        is_new = now != before or bool(marks[turn.pk])
        found.append(_code(snapshot, marks[turn.pk]) if snapshot and is_new else None)
        before = now
    return found


def _tests(snapshot: CodeSnapshot) -> TestsOut:
    visible, hidden = (coding.results(snapshot, fact) for fact in ("visible", "hidden"))
    return TestsOut(
        visible_passed=sum(visible),
        visible=len(visible),
        hidden_passed=sum(hidden),
        hidden=len(hidden),
    )


def _code(snapshot: CodeSnapshot, marks: list[MarkOut]) -> CodeOut:
    return CodeOut(
        language=snapshot.language,  # type: ignore[arg-type]
        code=snapshot.code,
        marks=marks,
        tests=_tests(snapshot) if snapshot.passed else None,
    )


def _false_claim(turn: Turn) -> QuoteOut:
    number = turn.false_sentence
    text = ""
    if number:
        start, end = places(turn.answer)[number - 1]
        text = turn.answer[start:end]
    return QuoteOut(turn=turn.number, sentence=number, text=text)


def _spoken(turn: Turn, code: CodeOut | None) -> SpokenOut:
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
        code=code,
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
