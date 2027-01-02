from collections.abc import Awaitable
from datetime import datetime
from typing import Annotated, Literal, Self
from uuid import UUID

from asgiref.sync import sync_to_async
from django.conf import settings
from django.db import close_old_connections
from django.db.models import Prefetch, Q
from django.http import HttpRequest, HttpResponse
from django.utils import timezone
from ninja import Query, Router, Schema, Status
from pydantic import AfterValidator, Field, model_validator

from ai.listener import NobodyHeard
from ai.models import Mode
from config.access import (
    HolderRequest,
    PersonRequest,
    ai,
    everybody,
    few,
    holder,
    interview_of_cookie,
    person,
    person_who_holds_it,
    pieces,
    read,
    write,
)
from config.problems import Problem
from config.schemas import Answer, Input, is_visible
from content.library import cards, field_of, fields
from interviews import coding, rules, speech, steps, work
from interviews.coding import Language
from interviews.graph import in_database
from interviews.models import CodingTask, Interview, Question, Turn
from interviews.rules import EndReason, Length, Type
from limits import budget
from limits.address import address_of, hidden
from own_accounts.models import OwnAccount
from practice import questions
from practice.models import has_work

router = Router(tags=["interviews"])
trial = Router(tags=["interviews"])

PAGE_SIZE = 20

type State = Literal["ready", "listening", "thinking", "finishing", "scored"]


class FieldOut(Schema):
    field: str
    name: str
    cards: int


class LengthOut(Schema):
    length: Literal["short", "full"]
    questions: int
    minutes: int


class TypeOut(Schema):
    type: Type
    lengths: list[LengthOut]
    # False: the person gave no CV and no code yet, so there is nothing to ask about.
    is_ready: bool


class Today(Schema):
    """The free interviews of the UTC day."""

    started: int
    limit: int
    # The next ones.
    new_at: datetime


class Choices(Schema):
    """What a person can choose before an interview."""

    fields: list[FieldOut]
    types: list[TypeOut]
    today: Today
    own_account: bool


class SkillScore(Schema):
    skill: str
    # None: no question about it was answered and judged.
    score: int | None


class InterviewLine(Schema):
    id: UUID
    # 'guide': from the guide of a team. Its questions have types of their own.
    type: Type | Literal["guide"]
    state: State
    length: Length
    # The name of the field for each main question, for example 'Databases'.
    skills: list[str]
    minutes: int
    created_at: datetime
    ends_at: datetime
    end_reason: EndReason | None
    # If it runs on the own account of the person. Else on the free units.
    own_account: bool


class InterviewWithScores(InterviewLine):
    type: Type
    # Empty while the interview runs.
    scores: list[SkillScore]


class InterviewPage(Schema):
    interviews: list[InterviewWithScores]
    has_more: bool


class HeardOut(Schema):
    """One spoken piece. Without a text, the listener still works on it."""

    number: int
    text: str | None


class TurnOut(Schema):
    """Never a point, a level or the reference: the interviewer does not say what is right."""

    number: int
    # The place of the main question in the outline.
    position: int
    # Only that it is one. The kind would tell which level the judge found.
    is_follow_up: bool
    skill: str
    bridge: str
    question: str
    hint: str
    # Only for the open question: a page that opens again can go on with these words.
    heard: list[HeardOut]
    answer: str
    skipped: bool
    answered: bool
    # Only for coding. The page shows the problem or the code first.
    phase: Literal["", "understand", "approach", "code", "test", "cost"]


class TestOut(Schema):
    input: str
    output: str


class TaskOut(Schema):
    """The coding problem, and the code that is saved."""

    title: str
    statement: str
    input: str
    output: str
    limits: list[str]
    # Only the visible ones. The page asks for the hidden ones when it needs them.
    tests: list[TestOut]
    starters: dict[Language, str]
    version: int
    # Empty until the person chooses one.
    language: Language | Literal[""]
    codes: dict[Language, str]
    # The results for exactly the saved code of the visible tests. Empty: they did not run.
    passed: list[bool]


class InterviewOut(InterviewLine):
    # 'candidate' and 'test_run' belong to a team.
    mode: Mode
    # For the way back, and only in a test run.
    opening: UUID | None
    # All questions so far. The last one waits for an answer when the state is `listening`.
    turns: list[TurnOut]
    # In `ready`: a task writes the questions now. The first one comes by itself.
    is_preparing: bool
    # In `thinking`: nobody works on the answer any more, so the person can try again.
    can_go_on: bool
    seconds_left: int
    # One question uses at most 5 minutes, or 20 for coding. After this many seconds the clock
    # stands still.
    clock_runs_for: int
    # Why the own account gave no answer. Empty when we do not know it.
    own_account_problem: Literal["", "removed", "refused", "no_money"]
    # Only for coding, and from the start on.
    task: TaskOut | None


class InterviewCreate(Input):
    key: UUID
    type: Type
    length: Literal["short", "full"]
    # Only for concepts.
    fields: list[str] = Field(default_factory=list, max_length=20)

    @model_validator(mode="after")
    def has_cards(self) -> Self:
        if not set(self.fields) <= set(fields()):
            raise ValueError("unknown field")
        if (self.type == "concepts") != bool(self.fields):
            raise ValueError("fields")
        return self


DAY = 24 * 60 * 60
DAYS = 7 * DAY


class Signals(Input):
    """What the page counted while the question was open."""

    away_times: int = Field(0, ge=0, le=10_000)
    away_seconds: int = Field(0, ge=0, le=DAYS)
    pasted_characters: int = Field(0, ge=0, le=1_000_000)
    first_character_seconds: int | None = Field(None, ge=0, le=DAYS)


TurnNumber = Annotated[int, Field(ge=1, le=1000)]


class AnswerIn(Input):
    turn: TurnNumber
    text: Answer | None = None
    skip: bool = False
    signals: Signals

    @model_validator(mode="after")
    def one_of_two(self) -> Self:
        if (self.text is None) != self.skip:
            raise ValueError("either a text or a skip")
        return self


def plain_code(code: str) -> str:
    """Only what an editor shows. The spaces at the start and the end stay: lines must keep their
    numbers."""
    code = code.replace("\r\n", "\n").replace("\r", "\n")
    return "".join(one for one in code if one in "\n\t" or is_visible(one))


class CodeIn(Input):
    # The version that the page began with.
    version: int = Field(ge=0, le=1_000_000)
    language: Language
    code: Annotated[str, Field(max_length=coding.MOST_CHARACTERS), AfterValidator(plain_code)]
    # What the browser found for exactly this code: for the visible tests, or for all. Empty: no
    # test ran.
    passed: list[bool] = Field(default_factory=list, max_length=100)


class SavedOut(Schema):
    version: int


class PayerIn(Input):
    own_account: bool


class HintIn(Input):
    turn: TurnNumber


def state_now(interview: Interview) -> tuple[State, EndReason | None]:
    """An interview is over when its last day has passed, also before the daily job writes it."""
    if interview.state not in Interview.OVER and interview.ends_at <= timezone.now():
        return "finishing", "end_date"
    return interview.state, interview.end_reason or None  # type: ignore[return-value]


def line_fields(interview: Interview, outline: list[Question]) -> dict[str, object]:
    state, end_reason = state_now(interview)
    return {
        "id": interview.id,
        "type": interview.type,
        "state": state,
        "length": interview.length,
        "skills": [question.skill for question in outline],
        "minutes": interview.seconds_limit // 60,
        "created_at": interview.created_at,
        "ends_at": interview.ends_at,
        "end_reason": end_reason,
        "own_account": interview.own_account,
    }


def outline_of(interview: Interview) -> list[Question]:
    main = [question for question in interview.questions.all() if not question.follow_up]
    return sorted(main, key=lambda question: question.position)


def scores_of(interview: Interview) -> list[SkillScore]:
    if not hasattr(interview, "report"):
        return []
    skills = sorted(interview.report.skills.all(), key=lambda one: one.position)
    return [SkillScore(skill=one.skill, score=one.score) for one in skills]


def describe(interview_id: UUID) -> InterviewOut:
    interview = Interview.objects.filter(id=interview_id).prefetch_related("questions").first()
    if interview is None:  # Deleted in this moment.
        raise Problem(404, "not_found")
    turns = list(interview.turns.select_related("question").order_by("number"))
    fields = line_fields(interview, outline_of(interview))
    open_for = 0
    if fields["state"] == "listening":
        seconds = (timezone.now() - turns[-1].asked_at).total_seconds()
        open_for = rules.counted(seconds, interview.extra_time, interview.type)
    left = interview.seconds_limit - interview.seconds_used - open_for
    return InterviewOut(
        **fields,  # type: ignore[arg-type]
        mode=interview.mode,  # type: ignore[arg-type]
        opening=interview.opening_id if interview.mode == "test_run" else None,
        turns=[describe_turn(turn) for turn in turns],
        is_preparing=fields["state"] == "ready" and steps.is_writing(interview),
        can_go_on=fields["state"] == "thinking" and steps.can_go_on(turns[-1]),
        seconds_left=max(0, left),
        clock_runs_for=rules.most_seconds(interview.type, interview.extra_time) - open_for,
        own_account_problem=turns[-1].failed_why if turns else "",  # type: ignore[arg-type]
        # Before the start the time does not run yet, so nobody reads the problem for free.
        task=describe_task(interview) if interview.type == "coding" and turns else None,
    )


def describe_task(interview: Interview) -> TaskOut:
    task: CodingTask = interview.task
    visible = [test for test in task.tests if test["visible"]]
    return TaskOut(
        **task.text,
        tests=[TestOut(input=one["input"], output=one["output"]) for one in visible],
        starters=task.starters,
        version=task.version,
        language=task.language,  # type: ignore[arg-type]
        codes=task.codes,
        passed=task.passed[: len(visible)],
    )


def describe_turn(turn: Turn) -> TurnOut:
    question = turn.question
    return TurnOut(
        number=turn.number,
        position=question.position,
        is_follow_up=question.follow_up != "",
        skill=question.skill,
        bridge=turn.bridge,
        question=question.text,
        hint=turn.hint,
        heard=[] if turn.answered_at else heard(turn),
        answer=turn.answer,
        skipped=turn.skipped,
        answered=turn.answered_at is not None,
        phase=question.phase,  # type: ignore[arg-type]
    )


def heard(turn: Turn) -> list[HeardOut]:
    # No text and an old claim: the server of the piece is gone, and its number is free again.
    dead = Q(text=None, claimed_at__lte=timezone.now() - speech.CLAIM_TTL)
    pieces = turn.pieces.exclude(dead).order_by("number").values_list("number", "text")
    return [HeardOut(number=number, text=text) for number, text in pieces]


type Result = InterviewOut | Status[InterviewOut]
# 409: the call does not fit the state. The body is the current state, so the page can go on.
STATES = {200: InterviewOut, 409: InterviewOut}


def result(interview_id: UUID, done: bool) -> Result:
    now = describe(interview_id)
    return now if done else Status(409, now)


@router.get("/choices", auth=read(person), response=Choices)
def show_choices(request: PersonRequest) -> Choices:
    topics = [field_of(topic) for topic in cards()]
    return Choices(
        fields=[
            FieldOut(field=field, name=name, cards=topics.count(field))
            for field, name in fields().items()
        ],
        types=[
            TypeOut(
                type=type,
                lengths=[
                    LengthOut(length=length, questions=plan.questions, minutes=plan.minutes)
                    for length, plan in plans.items()
                    if length != "one"
                ],
                is_ready=type != "cv" or has_work(request.auth),
            )
            for type, plans in rules.PLANS.items()
        ],
        today=Today(
            started=budget.starts_today(hidden("person", request.auth.email), "interview"),
            limit=budget.STARTS["interview"],
            new_at=budget.next_day(),
        ),
        own_account=OwnAccount.objects.filter(person=request.auth).exists(),
    )


@router.get("", auth=read(person), response=InterviewPage)
def list_interviews(
    request: PersonRequest, page: Annotated[int, Query(ge=1, le=10_000)] = 1
) -> InterviewPage:
    # A question holds long texts, and a line needs none of them.
    outline = Question.objects.filter(parent=None).only(
        "interview", "position", "skill", "follow_up"
    )
    # A test run stands with its opening.
    mine = request.auth.interviews.filter(opening=None).select_related("report")
    mine = mine.prefetch_related(Prefetch("questions", outline), "report__skills")
    mine = mine.order_by("-created_at", "id")
    start = (page - 1) * PAGE_SIZE
    found = list(mine[start : start + PAGE_SIZE + 1])
    return InterviewPage(
        interviews=[
            InterviewWithScores(
                **line_fields(one, outline_of(one)),  # type: ignore[arg-type]
                scores=scores_of(one),
            )
            for one in found[:PAGE_SIZE]
        ],
        has_more=len(found) > PAGE_SIZE,
    )


@router.post("", auth=ai(person), response=InterviewOut)
def create_interview(request: PersonRequest, body: InterviewCreate) -> InterviewOut:
    if body.type == "cv" and not has_work(request.auth):
        raise Problem(409, "setup_first")
    made = steps.create(request.auth, body.key, body.length, body.fields, body.type)
    return describe(made.id)


@router.get("/{uuid:interview}", auth=read(holder), response=InterviewOut)
def show_interview(request: HolderRequest, interview: UUID) -> InterviewOut:
    return describe(interview)


@router.delete("/{uuid:interview}", auth=write(person_who_holds_it), response={204: None})
def delete_interview(request: HolderRequest, interview: UUID) -> Status[None]:
    steps.delete(interview)
    return Status(204, None)


@router.post("/{uuid:interview}/start", auth=ai(holder), response=STATES)
async def start_interview(request: HolderRequest, interview: UUID, voice: bool = False) -> Result:
    """`voice`: if a candidate wants to speak. A person has it in the settings."""
    await give_connection_back()
    done = await or_a_day_more(interview, questions.start(interview, voice))
    return await sync_to_async(result)(interview, done)


@router.post("/{uuid:interview}/answers", auth=ai(holder), response=STATES)
async def answer_question(request: HolderRequest, interview: UUID, body: AnswerIn) -> Result:
    await give_connection_back()
    answered = work.answer(interview, body.turn, body.text, body.signals.model_dump())
    done = await or_a_day_more(interview, answered)
    return await sync_to_async(result)(interview, done)


@router.put(
    "/{uuid:interview}/code", auth=write(holder), response={200: SavedOut, 409: InterviewOut}
)
def save_code(
    request: HolderRequest, interview: UUID, body: CodeIn
) -> SavedOut | Status[InterviewOut]:
    """Every few seconds while the person writes, and after each run of the tests."""
    if not coding.fits(task_of(interview), body.passed):
        raise Problem(422, "input")
    version = steps.save_code(interview, body.version, body.language, body.code, body.passed)
    if version is None:
        return Status(409, describe(interview))
    return SavedOut(version=version)


@router.get("/{uuid:interview}/hidden-tests", auth=read(holder), response=list[TestOut])
def show_hidden_tests(request: HolderRequest, interview: UUID) -> list[TestOut]:
    """The browser runs them when the person sends the answer about the tests. They are no secret:
    the repo is public."""
    hidden = [test for test in task_of(interview).tests if not test["visible"]]
    return [TestOut(input=one["input"], output=one["output"]) for one in hidden]


def task_of(interview: UUID) -> CodingTask:
    task = CodingTask.objects.filter(interview=interview, interview__turns__number=1).first()
    if task is None:  # Not a coding interview, or it did not start.
        raise Problem(409, "no_code_here")
    return task


@router.post("/{uuid:interview}/continue", auth=ai(holder), response=STATES)
async def try_again(request: HolderRequest, interview: UUID) -> Result:
    await give_connection_back()
    done = await or_a_day_more(interview, work.try_again(interview))
    return await sync_to_async(result)(interview, done)


@router.put("/{uuid:interview}/payer", auth=write(person_who_holds_it), response=STATES)
def choose_payer(request: HolderRequest, interview: UUID, body: PayerIn) -> Result:
    return result(interview, steps.choose_payer(interview, body.own_account))


@router.post("/{uuid:interview}/hint", auth=ai(holder), response=STATES)
def give_hint(request: HolderRequest, interview: UUID, body: HintIn) -> Result:
    return result(interview, steps.give_hint(interview, body.turn))


# The sound is the whole body. A form with a file could write it to the disk.
WAV = {"requestBody": {"required": True, "content": {"audio/wav": {"schema": {"type": "string"}}}}}
NOT_HEARD = {"full": (429, "speech_full"), "busy": (503, "busy")}


@router.post(
    "/{uuid:interview}/speech",
    auth=pieces(holder),
    response={200: HeardOut, 409: InterviewOut},
    openapi_extra=WAV,
)
async def hear_piece(
    request: HolderRequest,
    interview: UUID,
    turn: TurnNumber,
    number: Annotated[int, Query(ge=1, le=10_000)],
) -> HeardOut | Status[InterviewOut]:
    if request.auth.mode == "trial":  # A visitor types. The units of visitors are few.
        raise Problem(403, "typing_only")
    fits = await sync_to_async(speech.is_open)(interview, turn)
    if fits:
        seconds = length_of(request.body)
        await give_connection_back()
        try:
            found = await speech.listen(interview, turn, number, request.body, seconds)
        except NobodyHeard:
            raise Problem(503, "listener") from None
        if isinstance(found, speech.Words):
            return HeardOut(number=number, text=found.text)
        if found != "late":
            raise Problem(*NOT_HEARD[found])
    return Status(409, await sync_to_async(describe)(interview))


def length_of(wav: bytes) -> float:
    if len(wav) > speech.MOST_BYTES:
        raise Problem(413, "too_large")
    try:
        return speech.seconds_of(wav)
    except speech.NoWav:
        raise Problem(422, "input") from None


@router.post("/{uuid:interview}/end", auth=write(holder), response=STATES)
def end_interview(request: HolderRequest, interview: UUID) -> Result:
    return result(interview, steps.end(interview))


async def or_a_day_more(interview_id: UUID, step: Awaitable[bool]) -> bool:
    """A candidate loses no day because others used the units: the link works one day longer."""
    try:
        return await step
    except Problem as error:
        if error.code in steps.NOTHING_LEFT:
            await in_database(steps.give_a_day, interview_id)
        raise


async def give_connection_back() -> None:
    """The rule for the caller used a connection. Without this, each request would hold one of the
    five in the pool while it waits for the models."""
    await sync_to_async(close_old_connections)()


class TrialIn(Input):
    type: Literal["concepts"]


@trial.post("", auth=few(everybody), response=InterviewOut)
def try_one_question(request: HttpRequest, body: TrialIn, response: HttpResponse) -> InterviewOut:
    """A browser that has a question already gets the same one again."""
    interview = interview_of_cookie(request)
    if interview is None:
        steps.delete_old_trials()  # Also when a scheduled job did not run.
        interview, token = steps.create_trial(address_of(request))
        response.set_cookie(
            settings.INTERVIEW_COOKIE_NAME,
            token,
            max_age=DAY,
            secure=settings.LIVE,
            httponly=True,
            samesite="Lax",
        )
    return describe(interview.id)
