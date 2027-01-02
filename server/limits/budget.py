"""The budget of the free service (ADR 0005): two pots of units for each UTC day.

`reserve` is the only way to get units for an interview, and `spend` is the only place that counts
used ones. Each step that pays for an AI service calls `spend` right after its call:

    await in_database(budget.spend, interview_id, mode, units)

The check for a new reservation reads one picture of the database, while it holds the lock of the
pot. So any number of starts at the same moment wait for each other, and a sum is never old.
"""

from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from typing import Literal
from uuid import UUID

from django.conf import settings
from django.db import connection, transaction
from django.db.models import F
from django.utils import timezone

from ai.models import Mode
from config.problems import Problem
from interviews.models import Interview
from interviews.rules import OWN_WORK, PLANS, Length, Type
from limits.address import hidden
from limits.models import Reservation, Start

type Group = Literal["candidates", "students", "visitors"]
type Kind = Literal[
    "interview",
    "drill",
    "trial",
    "draft",
    "own_draft",
    "facts",
    "own_facts",
    "candidate",
    "test_run",
]


@dataclass(frozen=True)
class Pot:
    lock: int  # Any fixed number, but each pot has its own one.
    units: int
    groups: tuple[Group, ...]


CANDIDATES = Pot(5001, 3_200, ("candidates",))
# Visitors share the pot of the students, but get only a part of it.
STUDENTS = Pot(5002, 6_800, ("students", "visitors"))
VISITORS_AT_MOST = 1_000

GROUPS: dict[Mode, Group] = {
    "practice": "students",
    "drill": "students",
    "retry": "students",
    "trial": "visitors",
    "candidate": "candidates",
    "test_run": "candidates",
}
KINDS: dict[Mode, Kind] = {
    "practice": "interview",
    "drill": "drill",
    "retry": "drill",
    "trial": "trial",
    "candidate": "candidate",
    "test_run": "test_run",
}
# Starts in one UTC day: for a person, for the network address of visitors, for the candidates and
# the test runs of a team, and for drafts of a guide for a team and for a member. An own account has
# no budget, and still an end for each team.
# 'facts' is one source that the finder reads for a person: a CV, a job or a repo.
STARTS: dict[Kind, int] = {
    "interview": 2,
    "drill": 5,
    "trial": 3,
    "draft": 5,
    "own_draft": 20,
    "facts": 10,
    "own_facts": 40,
    "candidate": 2,
    "test_run": 2,
}

# One typed answer used 6.2 units with the judge Gemma (`docs/learning/03.md`). This leaves room
# for long answers, a second try and the backup.
UNITS_FOR_A_TYPED_ANSWER = 20
# 20 for one try of the model, and one in four needs a second one (`docs/learning/07.md`).
UNITS_FOR_A_WRITTEN_QUESTION = 25
# The judge of a coding interview also reads the problem and the code: 8 to 18 units for normal
# programs, and 48 for the longest one that fits (`docs/learning/09.md`). Two of the five phases
# come before the code. So 15 answers with 35 also hold the worst case.
UNITS_FOR_AN_ANSWER_WITH_CODE = 35
ANSWERS_FOR_A_QUESTION = 3  # A main question and two follow-ups.
# The writer makes one call for each skill, and an interview has at most 5 skills.
UNITS_FOR_A_REPORT = 100
# 46.6 units for each minute of sound, and the judge.
UNITS_BY_VOICE: dict[Length, int] = {"full": 1_600, "short": 800, "one": 250}
UNITS_FOR_A_MINUTE = 47

# One draft of a guide. 10 real job descriptions used 114 to 136 units (`docs/learning/13.md`).
DRAFT_UNITS = 150

# The finder reads one source. A repo is the largest one (`docs/learning/07.md`).
FACTS_UNITS = 150

# After the last answer. An interview stays open for 7 days, and a forgotten one must not block
# the pot for a week.
LIFE = timedelta(minutes=60)
# A new start still counts a reservation that ended just now. Its interview could get a longer
# life in a transaction that is not finished yet.
GRACE = timedelta(seconds=60)


def amount(length: Length, by_voice: bool = False, type: Type = "concepts") -> int:
    if by_voice:
        return UNITS_BY_VOICE[length]
    answer = UNITS_FOR_AN_ANSWER_WITH_CODE if type == "coding" else UNITS_FOR_A_TYPED_ANSWER
    each = ANSWERS_FOR_A_QUESTION * answer
    if type in OWN_WORK:
        each += UNITS_FOR_A_WRITTEN_QUESTION
    return PLANS[type][length].questions * each


def amount_for(interview: Interview, by_voice: bool = False) -> int:
    """`amount` for this interview. The guide of a team has its own number of questions and
    minutes. By voice it reserves at most as much as a full practice interview: nobody speaks all
    the time, and so the 2 interviews of a team always fit into the pot of a new day."""
    length: Length = interview.length  # type: ignore[assignment]
    if interview.opening_id is None:
        return amount(length, by_voice, interview.type)  # type: ignore[arg-type]
    questions = interview.questions.filter(parent=None).count()
    typed = questions * ANSWERS_FOR_A_QUESTION * UNITS_FOR_A_TYPED_ANSWER
    if not by_voice:
        return typed
    minutes = interview.seconds_limit // 60
    spoken = minutes * UNITS_FOR_A_MINUTE + typed + UNITS_FOR_A_REPORT
    return max(typed, min(spoken, UNITS_BY_VOICE["full"]))


def today() -> date:
    """Cloudflare gives new units at 00:00 UTC."""
    return timezone.now().astimezone(UTC).date()


def next_day() -> datetime:
    return datetime.combine(today() + timedelta(days=1), time(), UTC)


def until_next_day() -> int:
    return max(1, int((next_day() - timezone.now()).total_seconds()) + 1)


def pot_of(group: Group) -> Pot:
    return CANDIDATES if group == "candidates" else STUDENTS


_TAKEN = """
    SELECT (SELECT coalesce(sum(units), 0) FROM limits_used
            WHERE day = %(day)s AND "group" = ANY(%(groups)s))
         + (SELECT coalesce(sum(greatest(amount - used, 0)), 0) FROM limits_reservation
            WHERE lives_until > %(after)s AND "group" = ANY(%(groups)s)
              AND interview_id IS DISTINCT FROM %(but)s)
"""


def taken(groups: tuple[Group, ...], but: UUID | None = None) -> float:
    """Used today, and what the running interviews can still use. What they used already is in the
    first sum, so nothing counts twice, also not after midnight. One statement: a second one could
    see a use that the first one did not see."""
    with connection.cursor() as cursor:
        after = timezone.now() - GRACE
        cursor.execute(_TAKEN, {"day": today(), "groups": list(groups), "after": after, "but": but})
        return float(cursor.fetchone()[0])


def has_room(group: Group, units: float, but: UUID | None = None) -> bool:
    pot = pot_of(group)
    if taken(pot.groups, but) + units > pot.units * settings.POTS_TIMES:
        return False
    at_most = VISITORS_AT_MOST * settings.POTS_TIMES
    return group != "visitors" or taken(("visitors",), but) + units <= at_most


def _lock(pot: Pot) -> None:
    """Until the end of the transaction."""
    with connection.cursor() as cursor:
        cursor.execute("SELECT pg_advisory_xact_lock(%s)", [pot.lock])


def starts_today(who: str, kind: Kind) -> int:
    return Start.objects.filter(day=today(), who=who, kind=kind).count()


def reserve(
    interview: Interview, who: str = "", units: float | None = None, by_voice: bool = False
) -> None:
    """Puts units aside for the interview, or raises the reason why not. Call it in the
    transaction that starts the interview or goes on with it.

    `who` is the hash that the limits of a person, an address or a team count. An interview counts
    as one start, whatever happens to it later.
    """
    assert connection.in_atomic_block  # noqa: S101  The lock would end at once.
    mode: Mode = interview.mode  # type: ignore[assignment]
    group = GROUPS[mode]
    _lock(pot_of(group))
    name = hidden("interview", str(interview.id))
    if who and not Start.objects.filter(interview=name).exists():
        kind = KINDS[mode]
        if starts_today(who, kind) >= STARTS[kind]:
            raise Problem(429, f"limit_{kind}", until_next_day())
        Start.objects.create(day=today(), who=who, kind=kind, interview=name)
    old = Reservation.objects.filter(interview=interview).first()
    used = old.used if old else 0
    wanted = amount_for(interview, by_voice) if units is None else units
    # The first start of a test run leaves room for one candidate by voice.
    spare = UNITS_BY_VOICE["full"] if mode == "test_run" and who and not old else 0
    if not has_room(group, max(wanted - used, 0) + spare, but=interview.id):
        can_type = by_voice and has_room(
            group, max(amount_for(interview) - used, 0) + spare, but=interview.id
        )
        raise Problem(429, "voice_pot_empty" if can_type else "pot_empty", until_next_day())
    Reservation.objects.update_or_create(
        interview=interview,
        defaults={"group": group, "amount": wanted, "lives_until": timezone.now() + LIFE},
    )


def drafts_of_a_day() -> int:
    """For the whole site on the free units: 10 on the live site. So many drafts, also all at the
    same moment, leave one interview by voice in the pot of the candidates."""
    spare = CANDIDATES.units * settings.POTS_TIMES - amount("full", by_voice=True)
    return spare // DRAFT_UNITS


def _draft_marks(mark: UUID) -> dict[str, str]:
    return {name: hidden(name, str(mark)) for name in ("team", "member", "site")}


@transaction.atomic
def start_draft(team_id: UUID, email: str, mark: UUID) -> None:
    """Counts one draft of a guide that the free units pay, or raises the reason why not.

    The count is for the team, for the member (else somebody could make new teams for more drafts)
    and for the whole site. A draft reserves no units, so the count of the site is what holds the
    floor of the candidates when many drafts start together."""
    _lock(CANDIDATES)
    callers = {
        "team": hidden("team", str(team_id)),
        "member": hidden("drafter", email),
        "site": hidden("site", "drafts"),
    }
    if any(starts_today(callers[name], "draft") >= STARTS["draft"] for name in ("team", "member")):
        raise Problem(429, "limit_draft", until_next_day())
    if starts_today(callers["site"], "draft") >= drafts_of_a_day():
        raise Problem(429, "draft_pot_empty", until_next_day())
    if not has_room("candidates", DRAFT_UNITS + amount("full", by_voice=True)):
        raise Problem(429, "draft_pot_empty", until_next_day())
    marks = _draft_marks(mark)
    for name, who in callers.items():
        Start.objects.create(day=today(), who=who, kind="draft", interview=marks[name])


@transaction.atomic
def start_own_draft(team_id: UUID, mark: UUID) -> None:
    """Counts one draft that the own account of a team pays. So a page that runs wild cannot spend
    the money of the team without an end."""
    _lock(CANDIDATES)  # Any lock does: the count and the new row must be one step.
    who = hidden("team", str(team_id))
    if starts_today(who, "own_draft") >= STARTS["own_draft"]:
        raise Problem(429, "limit_own_draft", until_next_day())
    mine = _draft_marks(mark)["team"]
    Start.objects.create(day=today(), who=who, kind="own_draft", interview=mine)


def forget_draft(mark: UUID) -> None:
    """A draft that cost nothing does not count."""
    Start.objects.filter(interview__in=_draft_marks(mark).values()).delete()


@transaction.atomic
def start_facts(email: str, mark: UUID, own_account: bool) -> None:
    """Counts one source that the finder reads, or raises the reason why not. It reserves nothing:
    it takes its units only while a full interview still fits into the pot after it."""
    _lock(STUDENTS)
    kind: Kind = "own_facts" if own_account else "facts"
    who = hidden("person", email)
    if starts_today(who, kind) >= STARTS[kind]:
        raise Problem(429, "limit_facts", until_next_day())
    if not own_account and not has_room("students", FACTS_UNITS + amount("full")):
        raise Problem(429, "pot_empty", until_next_day())
    Start.objects.create(day=today(), who=who, kind=kind, interview=hidden("facts", str(mark)))


def forget_facts(mark: UUID) -> None:
    """Nobody read the source, so it does not count."""
    Start.objects.filter(interview=hidden("facts", str(mark))).delete()


def keep(interview: Interview) -> None:
    """For each answer. A running interview never stops because of the budget. After a break of
    an hour its units are gone, and it needs new ones."""
    living = Reservation.objects.filter(interview=interview, lives_until__gt=timezone.now())
    if not living.update(lives_until=timezone.now() + LIFE):
        reserve(interview)


def keep_for_voice(interview: Interview) -> None:
    """For each spoken piece. The first one of a typed interview needs more units."""
    enough = Reservation.objects.filter(
        interview=interview,
        lives_until__gt=timezone.now(),
        amount__gte=amount_for(interview, by_voice=True),
    )
    if not enough.exists():
        reserve(interview, by_voice=True)


def keep_for_report(interview: Interview) -> None:
    """Before the writer starts. The units of the interview are still there, so an empty pot stops
    no report. Only after a break of an hour it needs new ones, for the writer alone."""
    reservation = Reservation.objects.filter(interview=interview)
    if not reservation.filter(lives_until__gt=timezone.now()).update(
        lives_until=timezone.now() + LIFE
    ):
        used = reservation.values_list("used", flat=True).first() or 0
        reserve(interview, units=used + UNITS_FOR_A_REPORT)


def release(interview: Interview) -> None:
    """When the report is complete, or when the interview goes on with an own account."""
    Reservation.objects.filter(interview=interview).delete()


def forget_start(interview_id: UUID) -> None:
    """An interview that ended before the first answer does not count."""
    Start.objects.filter(interview=hidden("interview", str(interview_id))).delete()


@transaction.atomic
def spend(interview_id: UUID | None, mode: Mode, units: float) -> None:
    """Counts units that an AI service used. Also when the interview ended or is gone: the
    provider counts them too. The unit belongs to the day on which it is used."""
    if units <= 0:
        return
    with connection.cursor() as cursor:
        cursor.execute(
            'INSERT INTO limits_used (day, "group", units) VALUES (%s, %s, %s) '
            'ON CONFLICT (day, "group") DO UPDATE SET units = limits_used.units + EXCLUDED.units',
            [today(), GROUPS[mode], units],
        )
    if interview_id:
        Reservation.objects.filter(interview_id=interview_id).update(used=F("used") + units)
