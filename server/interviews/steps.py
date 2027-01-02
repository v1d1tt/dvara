"""Every change of an interview. Each function is one database step.

Each step locks the row of the interview first, so two calls for the same interview wait for each
other, and the second one sees what the first one did. A step that does not fit the state changes
nothing and says so. The page then gets the current state.
"""

import secrets
from collections.abc import Collection, Mapping, Sequence
from dataclasses import dataclass, field, replace
from datetime import datetime, timedelta
from typing import Any
from uuid import UUID, uuid4

from django.db import transaction
from django.db.models import QuerySet
from django.utils import timezone

from accounts.models import Person
from ai.judge import Answered, Judgement, Program
from ai.models import Mode
from ai.writer import Skill, Written
from config.access import token_hash
from config.problems import Problem
from content.library import cards
from interviews import coding, rules
from interviews.cv import line_about
from interviews.hide import Seen, as_it_is, hide
from interviews.models import Interview, Question, Turn
from interviews.outline import (
    choose,
    choose_problem,
    choose_skills,
    last_used,
    main_question,
    phases_of,
    topics_of,
)
from interviews.rules import Ask, EndReason, Length, Type
from limits import budget
from limits.address import hidden
from own_accounts.models import OwnAccount
from reports import numbers, words
from reports.models import Report, SkillResult
from teams.models import Team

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
    """The key of the own account, read again for each call: a removed one stops at once. An
    interview of a team runs on the account of the team, also the test run of a member."""
    if interview.opening_id:
        account = OwnAccount.objects.filter(team__openings=interview.opening_id).first()
    elif interview.person_id:
        account = OwnAccount.objects.filter(person=interview.person_id).first()
    else:
        return None
    return account.key() if account else None


def _get_units(interview: Interview, by_voice: bool = False) -> None:
    """Before the first question, and when an own account does not go on. `by_voice` is the wish
    of a candidate. A person has it in the settings."""
    person = interview.person
    if interview.opening:
        who = hidden("team", str(interview.opening.team_id))
    else:
        assert person  # noqa: S101  A visitor gets the units in `create_trial`.
        who = hidden("person", person.email)
    budget.reserve(interview, who, by_voice=person.voice_on if person else by_voice)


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
    profile = getattr(person, "profile", None)
    if type == "coding":
        problem = choose_problem(length, used, profile.level if profile else "")
        task, questions = phases_of(interview, problem)
        task.save()
    elif type == "concepts":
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


@transaction.atomic
def create_for_team(
    opening_id: UUID,
    questions: Sequence[Mapping[str, Any]],
    minutes: int,
    *,
    invite_id: UUID | None = None,
    extra_time: int = 0,
    ends_at: datetime | None = None,
    person: Person | None = None,
    key: UUID | None = None,
) -> tuple[Interview, str]:
    """An interview from the guide of a team: of a candidate with an invite, or the test run of a
    person. The questions are copied, so the draft of a guide can change after a test run. Also
    the secret for the cookie of a candidate. It is empty for a person."""
    token = "" if person else secrets.token_urlsafe(32)
    interview = Interview.objects.create(
        person=person,
        cookie_hash=token_hash(token) if token else None,
        opening_id=opening_id,
        invite_id=invite_id,
        create_key=key or uuid4(),
        mode="test_run" if person else "candidate",
        type="guide",
        length="full",
        extra_time=extra_time,
        seconds_limit=rules.longer(minutes * 60, extra_time),
        ends_at=ends_at or timezone.now() + KEEP_OPEN,
    )
    # The page says who hears the voice. The start looks again.
    interview.own_account = key_of(interview) is not None
    interview.save(update_fields=["own_account"])
    Question.objects.bulk_create(
        Question(interview=interview, position=position, **one)
        for position, one in enumerate(questions, 1)
    )
    return interview, token


@transaction.atomic
def new_cookie(interview_id: UUID) -> str:
    """The secret for another browser. The cookie of the browser before stops at once."""
    token = secrets.token_urlsafe(32)
    Interview.objects.filter(id=interview_id).update(cookie_hash=token_hash(token))
    return token


def delete_old_trials() -> int:
    old = Interview.objects.filter(mode="trial", created_at__lte=timezone.now() - KEEP_TRIAL)
    return old.delete()[1].get("interviews.Interview", 0)


def _not_written(interview: Interview) -> QuerySet[Question]:
    return interview.questions.filter(parent=None, text="")


def is_writing(interview: Interview) -> bool:
    """If a task writes the questions now. An older one belongs to a server that is gone."""
    since = interview.writing_since
    return since is not None and since > timezone.now() - CLAIM_TTL


def _get_payer(interview: Interview, by_voice: bool = False) -> None:
    """Only the start knows if there are still units. The page shows the limits before. A team
    that has an own account now pays with it. Nobody asks the candidate."""
    if interview.opening_id:
        interview.own_account = key_of(interview) is not None
    if not interview.own_account:
        _get_units(interview, by_voice)
    elif key_of(interview) is None:
        raise Problem(409, "no_own_account")


def _leave_own_account(interview: Interview, failed_why: str) -> None:
    """The own account of the team did not answer, and a candidate cannot repair it. So a new try
    takes free units: they cost nobody money. Practice never does this without a press."""
    if interview.opening_id and interview.own_account:
        if failed_why or key_of(interview) is None:
            interview.own_account = False
            interview.save(update_fields=["own_account"])


# The reasons why an interview cannot start or go on today.
NOTHING_LEFT = frozenset({"pot_empty", "voice_pot_empty", "limit_candidate"})


@transaction.atomic
def give_a_day(interview_id: UUID) -> None:
    """There were no units for a candidate today, so the link works one day longer. Once for each
    day. Call it after the step that failed: an error takes back what its own step wrote."""
    lock_team_of(interview_id)
    interview = _open(interview_id)
    if interview is None or interview.invite is None:
        return
    invite, today = interview.invite, budget.today()
    if invite.moved_on != today:
        invite.moved_on = today
        invite.ends_at += timedelta(days=1)
        invite.save(update_fields=["moved_on", "ends_at"])
        interview.ends_at = invite.ends_at
        interview.save(update_fields=["ends_at"])


def lock_team_of(interview_id: UUID) -> None:
    """Every write to an invite holds the lock of its team, and takes it before the interview."""
    team = Team.objects.filter(openings__interviews=interview_id).values_list("id", flat=True)
    if team_id := team.first():
        lock_team(team_id)


def lock_team(team_id: UUID) -> None:
    list(Team.objects.select_for_update().filter(id=team_id))


def lock_all(interviews: QuerySet[Interview]) -> None:
    """Before a delete of more than one: the tasks that work on them finish their step first."""
    list(interviews.order_by("id").select_for_update(of=("self",)))


@transaction.atomic
def move_end(interview_id: UUID, ends_at: datetime) -> None:
    Interview.objects.filter(id=interview_id).update(ends_at=ends_at)


@transaction.atomic
def start(interview_id: UUID, by_voice: bool = False) -> bool:
    interview = _open(interview_id)
    if interview is None or interview.state != State.READY or _not_written(interview).exists():
        return False
    _get_payer(interview, by_voice)
    _begin(interview)
    return True


def _begin(interview: Interview) -> None:
    if interview.invite_id is None:  # The team chose the last day of its link.
        interview.ends_at = timezone.now() + KEEP_OPEN
    question = interview.questions.get(position=1, parent=None)
    _ask(interview, 1, question, _from_the_cv(interview, question))


def _from_the_cv(interview: Interview, question: Question) -> str:
    """What the interviewer says before a question about the own work of a candidate. The question
    itself is the same for everybody."""
    if interview.invite is None or question.type != "cv":
        return ""
    said = interview.turns.exclude(bridge="").values_list("bridge", flat=True)
    return line_about(question.text, interview.invite.cv_text, list(said))


def seen_by_models(interview: Interview, answer: str) -> Seen:
    """The answer as a model gets it. The judge, the bridge and the writer get nothing else."""
    if interview.invite:
        return hide(answer, interview.invite.name)
    if interview.opening_id and interview.person:  # A test run has the same rules.
        return hide(answer, interview.person.name)
    return as_it_is(answer)


def program_seen_by_models(interview: Interview, turn: Turn) -> Program | None:
    """The code as a model gets it, and the only way from a person's code to a model. The judge
    cuts the comments, but a name can also stand in a text or a variable. Nothing takes that out
    yet, so the code of a candidate may not go this way."""
    assert interview.opening_id is None  # noqa: S101
    return coding.program_of(turn)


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
    seconds = (now - turn.asked_at).total_seconds()
    interview.seconds_used += rules.counted(seconds, interview.extra_time, turn.question.type)
    coding.keep_with_answer(interview_id, turn)
    if interview.person_id:  # A visitor gets no more than the one day.
        interview.ends_at = now + KEEP_OPEN
    return _claim(interview, turn)


@transaction.atomic
def save_code(
    interview_id: UUID,
    version: int,
    language: coding.Language,
    code: str,
    passed: Sequence[bool],
) -> int | None:
    """At any time until the end, also while the judge reads an answer. None: the interview is
    over, or another tab has a newer state."""
    interview = _open(interview_id)
    if interview is None:
        return None
    return coding.save(interview, version, language, code, passed)


@transaction.atomic
def take_again(interview_id: UUID) -> tuple[int, UUID] | None:
    """The number and a new claim, for an answer that is saved but has no next question."""
    interview = _open(interview_id)
    if interview is None or interview.state != State.THINKING:
        return None
    turn = newest_turn(interview)
    if not can_go_on(turn):
        return None
    _leave_own_account(interview, turn.failed_why)
    if not interview.own_account:
        budget.keep(interview)
    return turn.number, _claim(interview, turn)


@transaction.atomic
def choose_payer(interview_id: UUID, own_account: bool) -> bool:
    """Free units or the own account. Only the person changes it: nothing else may cost money, and
    nothing goes back to the free units in silence."""
    interview = _open(interview_id) or _locked(interview_id)
    if interview is None or interview.state == State.SCORED or interview.opening_id:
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
        easier = group.main.easier or {"points": [], "question": ""}
        turn.hint = rules.hint(
            number, missing, easier.get("points", []), easier["question"] if fits else ""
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


def stop(interview: Interview) -> None:
    """A member ends the link, and the caller holds the lock of the team. What was answered stays.
    A task that works on an answer now finds its state gone and writes nothing."""
    locked = _locked(interview.id)
    if locked and locked.state not in Interview.OVER:
        _finish(locked, "stopped")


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
    def facts(self) -> set[int]:
        """The points that only a test result can show. The judge never gets them."""
        return {number for number, point in enumerate(self.main.points, 1) if point.get("fact")}

    @property
    def for_the_judge(self) -> list[int]:
        return [number for number in self.missing if number not in self.facts]

    @property
    def easier_used(self) -> bool:
        easier = self.main.easier.get("question")
        return not easier or any(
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
    question = turn.question
    group = Group.of(turn)
    if question.type == "coding" and _read_tests(turn, group):
        return None
    if turn.skipped or (rules.does_not_know(turn.answer) and not turn.shown):
        turn.judged = True
        turn.depth = "" if turn.skipped else "surface"
        turn.save()
        return None
    if question.follow_up == "harder":
        reference, points = group.main.harder["reference"], group.main.harder["points"]
    else:
        reference = group.main.reference
        points = [group.main.points[number - 1]["text"] for number in group.for_the_judge]
    text = question.text
    if question.parent:
        text = f"{group.main.text}\nFollow-up question: {text}"
    answer = seen_by_models(interview, turn.answer)
    own_work = group.main.type in rules.OWN_WORK
    answered = Answered(text, reference, points, answer.sentences, own_work)
    if question.type == "coding":
        answered = _with_code(answered, turn, group)
    return ToJudge(
        answered,
        interview.mode,  # type: ignore[arg-type]
        interview.person is not None and interview.person.google_service,
        _key(interview),
    )


def _read_tests(turn: Turn, group: Group) -> bool:
    """Saves what the test results prove. True: nothing is left for a model."""
    before = {one["point"] for earlier in group.turns[:-1] for one in earlier.shown}
    proved = [n for n in coding.proved(turn, group.main.points) if n not in before]
    turn.shown = [{"point": number, "tests": True} for number in proved]
    is_done = not turn.skipped and not group.for_the_judge
    if is_done:  # All other points were shown before.
        turn.judged, turn.judge_model = True, "tests"
        together = before | set(proved)
        turn.depth = rules.depth(together, len(group.main.points), group.why, False)
    turn.save()
    return is_done


def _with_code(answered: Answered, turn: Turn, group: Group) -> Answered:
    """In the phase 'code' the lines themselves can show a point, but a why needs words."""
    program = program_seen_by_models(group.main.interview, turn)
    in_code: frozenset[int] = frozenset()
    if program and turn.question.phase == "code":
        numbers = enumerate(group.for_the_judge, 1)
        in_code = frozenset(place for place, number in numbers if number not in group.why)
    return replace(
        answered,
        problem=coding.problem_text(group.main.interview.task),
        program=program,
        in_code=in_code,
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
    numbers = range(1, len(group.main.harder["points"]) + 1) if harder else group.for_the_judge
    shown = {numbers[point - 1]: sentence for point, sentence in found.shown.items()}
    facts = [one for one in turn.shown if one.get("tests")]  # From `to_judge`.
    in_code = {numbers[point - 1]: lines for point, lines in found.in_code.items()}
    if harder:  # It asks for a limit or a mix-up, so each of its points counts as a why point.
        depth = rules.depth(shown, len(numbers), numbers, found.false_claim)
    else:
        together = group.shown | set(shown) | set(in_code)
        depth = rules.depth(together, len(group.main.points), group.why, found.false_claim)
    turn.judged = True
    turn.depth = depth
    turn.shown = [
        *facts,
        *({"point": point, "sentence": sentence} for point, sentence in shown.items()),
        *({"point": point, "lines": list(lines)} for point, lines in in_code.items()),
    ]
    turn.near = [
        {"point": numbers[point - 1], "lines": list(lines)} for point, lines in found.near.items()
    ]
    turn.on_topic = found.on_topic
    turn.false_claim, turn.false_sentence = found.false_claim, found.false_sentence
    turn.judge_model = found.model
    turn.units += found.units
    turn.save()


def _standing(interview: Interview, turn: Turn, group: Group) -> rules.Standing:
    questions = interview.questions.filter(parent=None).count()
    missing = group.missing_and_not_asked
    return rules.Standing(
        # No model read it: a skip or 'I do not know'.
        depth=turn.depth if turn.judge_model else None,  # type: ignore[arg-type]
        answered=turn.question.follow_up or None,  # type: ignore[arg-type]
        follow_ups=len(group.turns) - 1,
        missing=[number for number in missing if number not in group.facts],
        easier_used=group.easier_used,
        # With extra time the same rules ask the same number of questions.
        seconds_left=(interview.seconds_limit - interview.seconds_used)
        * 100
        // (100 + interview.extra_time),
        questions_to_come=questions - group.main.position,
        has_harder=bool(group.main.harder),
        is_phase=group.main.type == "coding",
        missing_fact=next((number for number in missing if number in group.facts), None),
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
        seen_by_models(interview, turn.answer).text,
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
        question = _follow_up(group, step)
    elif step == "next_question":
        question = interview.questions.get(position=group.main.position + 1, parent=None)
        bridge = rules.go_on(number) if now.depth is None else ""
        bridge = " ".join(filter(None, [bridge, _from_the_cv(interview, question)]))
    else:
        _finish(interview, step)
        return False
    _ask(interview, number + 1, question, bridge)
    return True


def _follow_up(group: Group, ask: Ask) -> Question:
    """The fixed text of the card, word for word. No model can give the point away (ADR 0005)."""
    main = group.main
    if ask.point and main.type == "coding":
        text = coding.ask_with_lines(main, ask.point, group.turns)
    elif ask.point:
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
        phase=main.phase,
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
        _leave_own_account(interview, report.failed_why)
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
    return ToWrite(
        words.about(skill, lambda answer: seen_by_models(interview, answer)),
        interview.mode,  # type: ignore[arg-type]
        _key(interview),
    )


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
