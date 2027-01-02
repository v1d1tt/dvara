"""Every change of an interview. Each function is one database step.

Each step locks the row of the interview first, so two calls for the same interview wait for each
other, and the second one sees what the first one did. A step that does not fit the state changes
nothing and says so. The page then gets the current state.
"""

import secrets
from collections.abc import Collection, Mapping, Sequence
from dataclasses import dataclass, field
from datetime import timedelta
from typing import Any
from uuid import UUID, uuid4

from django.db import transaction
from django.db.models import QuerySet
from django.utils import timezone

from accounts.models import Person
from ai.judge import Answered, Judgement
from ai.models import Mode
from ai.writer import Skill, Written
from config.access import token_hash
from config.problems import Problem
from content.library import cards
from interviews import rules
from interviews.models import Interview, Question, Turn
from interviews.outline import choose, choose_skills, last_used, main_question, topics_of
from interviews.rules import Ask, EndReason, Length, Type
from limits import budget
from limits.address import hidden
from own_accounts.models import OwnAccount
from reports import numbers, words
from reports.models import Report, SkillResult

State = Interview.State

KEEP_OPEN = timedelta(days=7)  # After the last answer. The page names this number.
# The job that deletes them runs every 12 hours. So each row is gone within 24 hours, as the pages
# say. Two schedules with one run a day each: the free plan of the host surely takes those.
KEEP_TRIAL = timedelta(hours=11)
# A task stops itself after 50 s (`work.py`). So an older claim belongs to a server that is gone.
CLAIM_TTL = timedelta(seconds=60)


class ClaimLost(Exception):
    """Somebody else works on this answer now, or the interview is over or gone. Write nothing."""


class NoOwnAccount(Exception):
    """The interview runs on an own account, and that is gone or cannot be read."""


def _locked(interview_id: UUID) -> Interview | None:
    return Interview.objects.select_for_update().filter(id=interview_id).first()


def _open(interview_id: UUID) -> Interview | None:
    """The locked interview, if it still takes steps. The end date counts from the moment when
    it passes, also before the daily job comes."""
    interview = _locked(interview_id)
    if interview is None or interview.state in Interview.OVER:
        return None
    if interview.ends_at <= timezone.now():
        _finish(interview, "end_date")
        return None
    return interview


def _finish(interview: Interview, reason: EndReason) -> None:
    """The scores and the quotes are there at once. The units stay until the writer is done."""
    interview.state = State.FINISHING
    interview.end_reason = reason
    interview.ended_at = timezone.now()
    interview.save()
    _make_report(interview)
    if not interview.turns.filter(answered_at__isnull=False).exists():
        budget.forget_start(interview.id)


def _make_report(interview: Interview) -> None:
    numbers.make(interview)
    if not _to_write(interview).exists():
        _close(interview)


def _to_write(interview: Interview) -> QuerySet[SkillResult]:
    """The skills that wait for the writer. It writes nothing for a visitor, and nothing about a
    skill without a score."""
    if interview.mode == "trial":
        return SkillResult.objects.none()
    return SkillResult.objects.filter(report=interview.pk, score__isnull=False, reason="")


def _close(interview: Interview) -> None:
    """The report is complete. The thread of LangGraph goes at the same moment
    (`graph_tables.py`)."""
    interview.state = State.SCORED
    interview.save()
    budget.release(interview)


def newest_turn(interview: Interview) -> Turn:
    turns = interview.turns.select_related("question__parent")
    return turns.order_by("-number")[:1].get()


def can_go_on(work: Turn | Report) -> bool:
    """If an answer or a report waits for a new try: the models failed, or its server is gone."""
    return work.failed or (
        work.claimed_at is not None and work.claimed_at <= timezone.now() - CLAIM_TTL
    )


def report_waits(report: Report | None) -> bool:
    """If nobody writes the words of a report that is not complete. An interview from before the
    reports has none yet."""
    return report is None or report.claimed_at is None or can_go_on(report)


def _claim(interview: Interview, turn: Turn) -> UUID:
    interview.state = State.THINKING
    interview.save()
    turn.claim = uuid4()
    turn.claimed_at = timezone.now()
    turn.failed, turn.failed_why = False, ""
    turn.save()
    return turn.claim


def _ask(interview: Interview, number: int, question: Question, bridge: str = "") -> None:
    Turn.objects.create(
        interview=interview,
        number=number,
        question=question,
        bridge=bridge,
        asked_at=timezone.now(),
    )
    interview.state = State.LISTENING
    interview.save()


def key_of(interview: Interview) -> str | None:
    """The key of the own account, read again for each call: a removed one stops at once."""
    account = OwnAccount.objects.filter(person=interview.person_id).first()
    return account.key() if interview.person_id and account else None


def _get_units(interview: Interview) -> None:
    """Before the first question, and when an own account does not go on."""
    assert interview.person  # noqa: S101  A visitor gets the units in `create_trial`.
    person = interview.person
    budget.reserve(interview, hidden("person", person.email), by_voice=person.voice_on)


# Steps of the person


@transaction.atomic
def create(
    person: Person, key: UUID, length: Length, fields: Collection[str], type: Type = "concepts"
) -> Interview:
    """A question about the person's own work has no text before the start
    (`practice/questions.py`)."""
    Person.objects.select_for_update().filter(id=person.id).first()
    if made := Interview.objects.filter(person=person, create_key=key).first():
        return made
    plan = rules.PLANS[type][length]
    interview = Interview.objects.create(
        person=person,
        create_key=key,
        mode="practice",
        type=type,
        length=length,
        own_account=OwnAccount.objects.filter(person=person).exists(),
        seconds_limit=plan.minutes * 60,
        ends_at=timezone.now() + KEEP_OPEN,
    )
    # The new interview has no question yet, so it does not count here.
    used = last_used(person)
    if type == "concepts":
        profile = getattr(person, "profile", None)
        wanted = (profile.job_fields, profile.level) if profile else ((), "")
        topics = choose(topics_of(fields), used, plan.questions, *wanted)
        questions = [main_question(interview, n, topic) for n, topic in enumerate(topics, 1)]
    else:
        skills = choose_skills(type, used, plan.questions)
        questions = [
            Question(interview=interview, position=n, type=type, topic=topic, skill=name)
            for n, (topic, name) in enumerate(skills.items(), 1)
        ]
    Question.objects.bulk_create(questions)
    return interview


@transaction.atomic
def create_trial(address: str) -> tuple[Interview, str]:
    """One question for a visitor, already started. Also the secret for the cookie: the database
    has only its hash. Visitors share the day's questions of their network address."""
    token = secrets.token_urlsafe(32)
    interview = Interview.objects.create(
        cookie_hash=token_hash(token),
        create_key=uuid4(),
        mode="trial",
        type="concepts",
        length="one",
        seconds_limit=rules.PLANS["concepts"]["one"].minutes * 60,
        ends_at=timezone.now() + KEEP_TRIAL,
    )
    budget.reserve(interview, hidden("address", address))
    [topic] = choose(list(cards()), {}, 1)
    question = main_question(interview, 1, topic)
    question.save()
    _ask(interview, 1, question)
    return interview, token


def delete_old_trials() -> int:
    old = Interview.objects.filter(mode="trial", created_at__lte=timezone.now() - KEEP_TRIAL)
    return old.delete()[1].get("interviews.Interview", 0)


def _not_written(interview: Interview) -> QuerySet[Question]:
    return interview.questions.filter(parent=None, text="")


def is_writing(interview: Interview) -> bool:
    """If a task writes the questions now. An older one belongs to a server that is gone."""
    since = interview.writing_since
    return since is not None and since > timezone.now() - CLAIM_TTL


def _get_payer(interview: Interview) -> None:
    """Only the start knows if there are still units. The page shows the limits before."""
    if not interview.own_account:
        _get_units(interview)
    elif key_of(interview) is None:
        raise Problem(409, "no_own_account")


@transaction.atomic
def start(interview_id: UUID) -> bool:
    interview = _open(interview_id)
    if interview is None or interview.state != State.READY or _not_written(interview).exists():
        return False
    _get_payer(interview)
    _begin(interview)
    return True


def _begin(interview: Interview) -> None:
    interview.ends_at = timezone.now() + KEEP_OPEN
    _ask(interview, 1, interview.questions.get(position=1, parent=None))


@dataclass(frozen=True)
class Writing:
    claim: UUID
    key: str = field(default="", repr=False)


@transaction.atomic
def take_writing(interview_id: UUID) -> Writing | None:
    """The claim to write the questions of an interview, at its start. None: nothing to write, or
    another task does it. The units are put aside first, for the questions too."""
    interview = _open(interview_id)
    if interview is None or interview.state != State.READY or is_writing(interview):
        return None
    if not _not_written(interview).exists():
        return None
    _get_payer(interview)
    interview.writing_claim, interview.writing_since = uuid4(), timezone.now()
    interview.save()
    return Writing(interview.writing_claim, _key(interview))


@transaction.atomic
def save_questions(interview_id: UUID, claim: UUID, texts: Sequence[Mapping[str, Any]]) -> bool:
    """All questions at once, and the first one is asked. From now on they are fixed."""
    interview = _open(interview_id)
    if interview is None or interview.state != State.READY or interview.writing_claim != claim:
        return False
    questions = interview.questions.filter(parent=None).order_by("position")
    for question, one in zip(questions, texts, strict=True):
        for name in ("text", "reference", "points", "harder", "easier"):
            setattr(question, name, one[name])
        question.save()
    interview.writing_claim = interview.writing_since = None
    _begin(interview)
    return True


@transaction.atomic
def stop_writing(interview_id: UUID, claim: UUID) -> None:
    """There are no questions, so the interview waits as before, and the start does not count."""
    interview = _locked(interview_id)
    if interview is None or interview.writing_claim != claim:
        return
    interview.writing_claim = interview.writing_since = None
    interview.save()
    budget.release(interview)
    budget.forget_start(interview.id)


@transaction.atomic
def take_answer(
    interview_id: UUID, number: int, answer: str | None, signals: Mapping[str, int | None]
) -> UUID | None:
    """Saves the answer before any model sees it, and gives the claim for the work on it. `None` as
    the answer is a skip. Only one call for each turn gets a claim."""
    interview = _open(interview_id)
    if interview is None or interview.state != State.LISTENING:
        return None
    turn = newest_turn(interview)
    if turn.number != number:
        return None
    if not interview.own_account:
        budget.keep(interview)
    now = timezone.now()
    turn.answer, turn.skipped, turn.answered_at = answer or "", answer is None, now
    for name, value in signals.items():
        setattr(turn, name, value)
    interview.seconds_used += rules.counted((now - turn.asked_at).total_seconds())
    if interview.person_id:  # A visitor gets no more than the one day.
        interview.ends_at = now + KEEP_OPEN
    return _claim(interview, turn)


@transaction.atomic
def take_again(interview_id: UUID) -> tuple[int, UUID] | None:
    """The number and a new claim, for an answer that is saved but has no next question."""
    interview = _open(interview_id)
    if interview is None or interview.state != State.THINKING:
        return None
    turn = newest_turn(interview)
    if not can_go_on(turn):
        return None
    if not interview.own_account:
        budget.keep(interview)
    return turn.number, _claim(interview, turn)


@transaction.atomic
def choose_payer(interview_id: UUID, own_account: bool) -> bool:
    """Free units or the own account. Only the person changes it: nothing else may cost money, and
    nothing goes back to the free units in silence."""
    interview = _open(interview_id) or _locked(interview_id)
    if interview is None or interview.state == State.SCORED:
        return False
    if interview.own_account == own_account:
        return True
    interview.own_account = own_account
    if own_account:
        if key_of(interview) is None:
            raise Problem(409, "no_own_account")
        budget.release(interview)
    elif interview.state == State.FINISHING:
        budget.keep_for_report(interview)
    elif interview.state != State.READY:  # Else the start gets them.
        _get_units(interview)
    interview.save(update_fields=["own_account"])
    return True


@transaction.atomic
def delete(interview_id: UUID) -> None:
    """The start of an interview without an answer does not count, as when the person ends it."""
    interview = _locked(interview_id)
    if interview is None:
        return
    if not interview.turns.filter(answered_at__isnull=False).exists():
        budget.forget_start(interview.id)
    interview.delete()


@transaction.atomic
def give_hint(interview_id: UUID, number: int) -> bool:
    """One hint for each question. A second call finds the same one."""
    interview = _open(interview_id)
    if interview is None or interview.state != State.LISTENING:
        return False
    turn = newest_turn(interview)
    if turn.number != number:
        return False
    if not turn.hint:
        group = Group.of(turn)
        missing = [turn.question.point] if turn.question.point else group.missing
        # After a harder or an easier question the easier one does not help any more.
        fits = turn.question.follow_up in ("", "missing_point") and not group.easier_used
        easier = group.main.easier
        turn.hint = rules.hint(
            number, missing, easier["points"], easier["question"] if fits else ""
        )
        turn.save(update_fields=["hint"])
    return True


@transaction.atomic
def end(interview_id: UUID) -> bool:
    """The person ends the interview. While a task works on an answer, the page waits for it."""
    interview = _open(interview_id)
    if interview is None or interview.state == State.READY:
        return False
    if interview.state == State.THINKING and not can_go_on(newest_turn(interview)):
        return False
    _finish(interview, "person")
    return True


def end_old() -> int:
    """Ends each interview whose last day has passed."""
    old = Interview.objects.exclude(state__in=Interview.OVER).filter(ends_at__lte=timezone.now())
    count = 0
    for interview_id in list(old.values_list("id", flat=True)):
        with transaction.atomic():
            interview = _locked(interview_id)
            # An answer can come between the list and the lock. It moves the end date.
            if interview and interview.state not in Interview.OVER:
                if interview.ends_at <= timezone.now():
                    _finish(interview, "end_date")
                    count += 1
    return count


# Steps of the task that works on an answer


@dataclass(frozen=True)
class Group:
    """A main question with its follow-ups. Their points count together."""

    main: Question
    turns: list[Turn]

    @classmethod
    def of(cls, turn: Turn) -> "Group":
        """Up to this turn."""
        main = turn.question.parent or turn.question
        turns = Turn.objects.filter(
            interview_id=turn.interview_id,
            question__position=main.position,
            number__lte=turn.number,
        )
        return cls(main, list(turns.select_related("question").order_by("number")))

    @property
    def why(self) -> list[int]:
        return [number for number, point in enumerate(self.main.points, 1) if point["why"]]

    @property
    def shown(self) -> set[int]:
        """The main points that are shown. A harder question has points of its own."""
        return {
            one["point"]
            for turn in self.turns
            if turn.question.follow_up != "harder"
            for one in turn.shown
        }

    @property
    def missing(self) -> list[int]:
        """In the order of the card: so the judge gets them, and its point 1 is the first here."""
        return [n for n in range(1, len(self.main.points) + 1) if n not in self.shown]

    @property
    def missing_and_not_asked(self) -> list[int]:
        asked = [turn.question.point for turn in self.turns if turn.question.point]
        return rules.missing_points(len(self.main.points), self.why, self.shown, asked)

    @property
    def easier_used(self) -> bool:
        easier = self.main.easier["question"]
        return any(
            turn.question.follow_up == "easier" or turn.hint == easier for turn in self.turns
        )


def _work(interview_id: UUID, number: int, claim: UUID) -> tuple[Interview, Turn] | None:
    """The locked interview and the turn, for the task that holds the claim. None: this turn has
    its next question already, and only the graph did not save that it did this step."""
    interview = _locked(interview_id)
    if interview is None or interview.state != State.THINKING:
        raise ClaimLost
    turn = newest_turn(interview)
    if turn.claim != claim:
        raise ClaimLost
    return None if turn.number > number else (interview, turn)


@dataclass(frozen=True)
class ToJudge:
    answered: Answered
    mode: Mode
    google_service: bool
    # Of the own account. Empty: the free units.
    key: str = field(default="", repr=False)


def _key(interview: Interview) -> str:
    if not interview.own_account:
        return ""
    key = key_of(interview)
    if key is None:
        raise NoOwnAccount
    return key


@transaction.atomic
def to_judge(interview_id: UUID, number: int, claim: UUID) -> ToJudge | None:
    """What the judge must read. None when no model is needed."""
    work = _work(interview_id, number, claim)
    if work is None or work[1].judged:
        return None
    interview, turn = work
    if turn.skipped or rules.does_not_know(turn.answer):
        turn.judged = True
        turn.depth = "" if turn.skipped else "surface"
        turn.save()
        return None
    question = turn.question
    group = Group.of(turn)
    if question.follow_up == "harder":
        reference, points = group.main.harder["reference"], group.main.harder["points"]
    else:
        reference = group.main.reference
        points = [group.main.points[number - 1]["text"] for number in group.missing]
    text = question.text
    if question.parent:
        text = f"{group.main.text}\nFollow-up question: {text}"
    return ToJudge(
        Answered(
            text, reference, points, rules.sentences(turn.answer), group.main.type in rules.OWN_WORK
        ),
        interview.mode,  # type: ignore[arg-type]
        interview.person is not None and interview.person.google_service,
        _key(interview),
    )


@transaction.atomic
def save_judgement(interview_id: UUID, number: int, claim: UUID, found: Judgement) -> None:
    work = _work(interview_id, number, claim)
    if work is None:
        return
    _, turn = work
    group = Group.of(turn)
    harder = turn.question.follow_up == "harder"
    # The judge counted only the points that it got.
    numbers = range(1, len(group.main.harder["points"]) + 1) if harder else group.missing
    shown = {numbers[point - 1]: sentence for point, sentence in found.shown.items()}
    if harder:  # It asks for a limit or a mix-up, so each of its points counts as a why point.
        depth = rules.depth(shown, len(numbers), numbers, found.false_claim)
    else:
        together = group.shown | set(shown)
        depth = rules.depth(together, len(group.main.points), group.why, found.false_claim)
    turn.judged = True
    turn.depth = depth
    turn.shown = [{"point": point, "sentence": sentence} for point, sentence in shown.items()]
    turn.on_topic = found.on_topic
    turn.false_claim, turn.false_sentence = found.false_claim, found.false_sentence
    turn.judge_model = found.model
    turn.units += found.units
    turn.save()


def _standing(interview: Interview, turn: Turn, group: Group) -> rules.Standing:
    questions = interview.questions.filter(parent=None).count()
    return rules.Standing(
        # No model read it: a skip or 'I do not know'.
        depth=turn.depth if turn.judge_model else None,  # type: ignore[arg-type]
        answered=turn.question.follow_up or None,  # type: ignore[arg-type]
        follow_ups=len(group.turns) - 1,
        missing=group.missing_and_not_asked,
        easier_used=group.easier_used,
        seconds_left=interview.seconds_limit - interview.seconds_used,
        questions_to_come=questions - group.main.position,
    )


@dataclass(frozen=True)
class ToBridge:
    main_question: str
    answer: str
    mode: Mode
    key: str = field(default="", repr=False)


@transaction.atomic
def to_bridge(interview_id: UUID, number: int, claim: UUID) -> ToBridge | None:
    """What the interviewer takes up before the follow-up. None when there is no bridge."""
    work = _work(interview_id, number, claim)
    if work is None:
        return None
    interview, turn = work
    group = Group.of(turn)
    now = _standing(interview, turn, group)
    wanted = rules.takes_up_the_words(now.depth, turn.false_claim, now.follow_ups)
    if not wanted or not isinstance(rules.next_step(now), Ask):
        return None
    return ToBridge(
        group.main.text,
        turn.answer,
        interview.mode,  # type: ignore[arg-type]
        _key(interview),
    )


@transaction.atomic
def save_next(
    interview_id: UUID, number: int, claim: UUID, bridge: str = "", units: float = 0
) -> bool:
    """Asks the next question or ends the interview. False: it is the end."""
    work = _work(interview_id, number, claim)
    if work is None:
        return True
    interview, turn = work
    turn.units += units
    turn.save(update_fields=["units"])
    group = Group.of(turn)
    now = _standing(interview, turn, group)
    step = rules.next_step(now)
    if isinstance(step, Ask):
        question = _follow_up(group.main, step)
    elif step == "next_question":
        question = interview.questions.get(position=group.main.position + 1, parent=None)
        bridge = rules.go_on(number) if now.depth is None else ""
    else:
        _finish(interview, step)
        return False
    _ask(interview, number + 1, question, bridge)
    return True


def _follow_up(main: Question, ask: Ask) -> Question:
    """The fixed text of the card, word for word. No model can give the point away (ADR 0005)."""
    if ask.point:
        text = main.points[ask.point - 1]["ask"]
    else:
        text = (main.harder if ask.follow_up == "harder" else main.easier)["question"]
    return Question.objects.create(
        interview_id=main.interview_id,
        position=main.position,
        parent=main,
        type=main.type,
        follow_up=ask.follow_up,
        point=ask.point,
        topic=main.topic,
        skill=main.skill,
        text=text,
    )


# The reasons that the person can change at OpenRouter.
WHY = {"removed": "removed", "http_401": "refused", "http_402": "no_money"}


@transaction.atomic
def save_failure(
    interview_id: UUID, claim: UUID, units: float, reasons: Collection[str] = ()
) -> None:
    """The answer stays, the state stays, and the person can try again."""
    interview = _locked(interview_id)
    if interview is None or interview.state != State.THINKING:
        return
    turn = newest_turn(interview)
    if turn.claim == claim:
        turn.failed = True
        turn.units += units
        if interview.own_account:
            turn.failed_why = next((WHY[one] for one in reasons if one in WHY), "")
        turn.save(update_fields=["failed", "units", "failed_why"])


def needs_thread(interview_id: UUID) -> bool:
    return Interview.objects.filter(id=interview_id).exclude(state=State.SCORED).exists()


# Steps of the task that writes a report


def take_report(interview_id: UUID) -> UUID | None:
    """A claim for the words of the report. Only one of two calls at the same moment gets it."""
    with transaction.atomic():
        interview = _open(interview_id) or _locked(interview_id)
        # From before the reports. Its numbers stay, also when there are no units for the words.
        if interview and interview.state == State.FINISHING:
            _make_report(interview)
    with transaction.atomic():
        interview = _locked(interview_id)
        if interview is None or interview.state != State.FINISHING:
            return None
        report = Report.objects.get(interview=interview)
        if not report_waits(report):
            return None
        if not interview.own_account:
            budget.keep_for_report(interview)
        report.claim, report.claimed_at = uuid4(), timezone.now()
        report.failed, report.failed_why = False, ""
        report.save()
        return report.claim


def _report(interview_id: UUID, claim: UUID) -> tuple[Interview, Report]:
    """The locked interview with its report, for the task that holds the claim."""
    interview = _locked(interview_id)
    if interview is None or interview.state != State.FINISHING:
        raise ClaimLost
    report = Report.objects.get(interview=interview)
    if report.claim != claim:
        raise ClaimLost
    return interview, report


@dataclass(frozen=True)
class ToWrite:
    skill: Skill
    mode: Mode
    key: str = field(default="", repr=False)


@transaction.atomic
def skills_to_write(interview_id: UUID, claim: UUID) -> list[int]:
    """Only what is missing: each skill saves its own words."""
    interview, _ = _report(interview_id, claim)
    return list(_to_write(interview).order_by("position").values_list("id", flat=True))


@transaction.atomic
def to_write(interview_id: UUID, skill_id: int, claim: UUID) -> ToWrite | None:
    """What the writer must read about one skill. None when its words are there."""
    interview, _ = _report(interview_id, claim)
    skill = _to_write(interview).filter(id=skill_id).first()
    if skill is None:
        return None
    return ToWrite(words.about(skill), interview.mode, _key(interview))  # type: ignore[arg-type]


@transaction.atomic
def save_words(interview_id: UUID, skill_id: int, claim: UUID, written: Written) -> None:
    interview, _ = _report(interview_id, claim)
    if skill := _to_write(interview).filter(id=skill_id).first():
        words.save(skill, written)


@transaction.atomic
def save_report(interview_id: UUID, claim: UUID) -> bool:
    """False: a skill has no words yet."""
    interview, _ = _report(interview_id, claim)
    if _to_write(interview).exists():
        return False
    _close(interview)
    return True


@transaction.atomic
def save_report_failure(interview_id: UUID, claim: UUID, reasons: Collection[str] = ()) -> None:
    """The numbers, the quotes and the words that are there stay, and the person can try again."""
    interview = _locked(interview_id)
    if interview is None or interview.state != State.FINISHING:
        return
    report = Report.objects.get(interview=interview)
    if report.claim == claim:
        report.failed = True
        if interview.own_account:
            report.failed_why = next((WHY[one] for one in reasons if one in WHY), "")
        report.save()


def ms_since_the_end(interview_id: UUID) -> int:
    """For the log: how long the person waited for the report after the last answer."""
    ended = Interview.objects.filter(id=interview_id).values_list("ended_at", flat=True).first()
    return round((timezone.now() - ended).total_seconds() * 1000) if ended else 0
