"""Finds the facts in one source and saves them. The text of the source is not saved.

The work goes on when the page closes, so that every used unit is counted.
"""

import asyncio
import logging
import time
from collections.abc import Collection, Sequence
from dataclasses import dataclass
from uuid import UUID, uuid4

from django.db import transaction
from django.utils import timezone

from accounts.models import Person
from ai import finder
from ai.forms import Calls
from ai.proof import stands_in
from config.problems import Problem
from content.library import fields
from interviews.graph import in_database
from limits import budget, model_state
from own_accounts.models import OwnAccount
from practice import checks
from practice.models import Fact, Profile, Repo

log = logging.getLogger(__name__)

LIMIT = 55.0  # seconds. The page waits 70 s (web/src/api/client.ts).
MOST = {"cv": 16, "repo": 10, "job": 8}  # Facts that the finder may add for one source.
MOST_REPOS = 3
MOST_FACTS = 100  # Of one person, with the own ones.
# The model reads at most this much of a repo: 200 KB would cost more than a whole interview.
CODE_FOR_THE_MODEL = 20_000
KINDS = {"cv": ("work", "choice", "result"), "repo": ("code", "choice", "work"), "job": ("need",)}


@dataclass(frozen=True)
class CodeFile:
    path: str
    text: str


@dataclass(frozen=True)
class Sent:
    """What the person sent. `files` only for a repo, `text` for the others."""

    source: str
    text: str = ""
    name: str = ""
    commit: str = ""
    files: Sequence[CodeFile] = ()


def share(lengths: Sequence[int], most: int) -> list[int]:
    """How much of each file the model reads. Short files go in whole, and the long ones share
    the rest in equal parts."""
    shares = [0] * len(lengths)
    left = most
    for done, index in enumerate(sorted(range(len(lengths)), key=lambda one: lengths[one])):
        shares[index] = min(lengths[index], left // (len(lengths) - done))
        left -= shares[index]
    return shares


def checked(sent: Sent, found: finder.Facts) -> list[Fact]:
    """The facts that the source proves. Nobody else decides this, so the rest is thrown away."""
    facts: list[Fact] = []
    texts = {file.path: file.text for file in sent.files}
    subjects: dict[str, str] = {}
    for one in found.facts:
        path = one.file if one.file in texts else ""
        if texts and not path:
            path = next((p for p, text in texts.items() if checks.place_of(one.quote, text)), "")
        source = texts.get(path, "") if texts else sent.text
        place = checks.place_of(one.quote, source)
        everything = "\n".join([sent.name, path, source, *texts.values()])
        kind = one.kind if one.kind in KINDS[sent.source] else KINDS[sent.source][0]
        text = checks.shorten(one.text, checks.LONGEST_TEXT)
        subject = one.subject[:80].strip()
        if (
            place is None
            or not checks.is_fine(text)
            or not stands_in(text, everything)
            or (subject and not checks.is_fine_subject(subject, everything))
            or any(text.casefold() == fact.text.casefold() for fact in facts)
        ):
            continue
        # A model writes one name in two ways. The first one counts.
        subject = subjects.setdefault(subject.casefold(), subject)
        if texts and kind == "code" and checks.is_words(path):
            kind = "work"
        quote = " ".join(source[place[0] : place[1]].split())
        facts.append(
            Fact(
                source=sent.source,
                subject=subject,
                kind=kind,
                text=text,
                quote=checks.shorten(quote, checks.LONGEST_QUOTE),
                file=path,
                piece=checks.piece_around(source, place) if kind == "code" else "",
            )
        )
    return facts[: MOST[sent.source]]


def _begin(person: Person, sent: Sent, mark: UUID) -> str:
    """The key of the own account, or a counted start on the free units."""
    if sent.source == "repo":
        others = person.repos.exclude(name__iexact=sent.name)
        if others.count() >= MOST_REPOS:
            raise Problem(409, "too_many_repos")
    account = OwnAccount.objects.filter(person=person).first()
    if account and (key := account.key()):
        budget.start_facts(person.email, mark, own_account=True)
        return key
    if account:
        raise Problem(409, "own_account_refused")
    budget.start_facts(person.email, mark, own_account=False)
    return ""


async def find(person: Person, sent: Sent) -> None:
    """Reads one source and puts its facts in the place of the old ones. Raises a Problem."""
    mark, start = uuid4(), time.perf_counter()
    key = await in_database(_begin, person, sent, mark)
    used, worked = 0.0, False

    async def count(units: float, failed: tuple[str, ...], good: str) -> None:
        nonlocal used, worked
        used, worked = used + units, worked or bool(units or good)
        if not key:
            await in_database(budget.spend, None, "practice", units)
            await in_database(model_state.saw, failed, good)

    calls = Calls(key=key, down=() if key else await in_database(model_state.down), used=count)
    result, seen, kept = "failed", 0, 0
    try:
        async with asyncio.timeout(LIMIT):
            found = await _ask(calls, sent)
        if found is None:
            raise Problem(409, calls.refused) if calls.refused else Problem(503, "facts_failed")
        facts = checked(sent, found)
        seen, kept = len(found.facts), len(facts)
        if not facts:
            raise Problem(422, "no_facts")
        await in_database(save, person.id, sent, facts, [f for f in found.fields if f in fields()])
        result = "ok"
    except TimeoutError:
        raise Problem(503, "facts_failed") from None
    except Problem as error:
        result = error.code
        raise
    finally:
        if not worked:
            await in_database(budget.forget_facts, mark)
        ms = round((time.perf_counter() - start) * 1000)
        log.info(
            "facts source=%s result=%s own_account=%d units=%.0f found=%d kept=%d ms=%d",
            *(sent.source, result, bool(key), used, seen, kept, ms),
        )


async def _ask(calls: Calls, sent: Sent) -> finder.Facts | None:
    if sent.source == "cv":
        return await finder.in_cv(calls, sent.text)
    if sent.source == "job":
        return await finder.in_job(calls, sent.text, fields())
    parts = share([len(file.text) for file in sent.files], CODE_FOR_THE_MODEL)
    files = [(file.path, file.text[:part]) for file, part in zip(sent.files, parts, strict=True)]
    return await finder.in_code(calls, sent.name, files)


@transaction.atomic
def save(person_id: UUID, sent: Sent, facts: Sequence[Fact], job_fields: Collection[str]) -> None:
    """The facts of the person stay, and one from the same piece does not come a second time."""
    person = Person.objects.select_for_update().filter(id=person_id).first()
    if person is None:  # The account was deleted in the meantime.
        return
    now = timezone.now()
    repo = None
    if sent.source == "repo":
        if person.repos.exclude(name__iexact=sent.name).count() >= MOST_REPOS:
            raise Problem(409, "too_many_repos")
        repo = person.repos.filter(name__iexact=sent.name).first() or Repo(person=person)
        repo.name, repo.commit, repo.read_at = sent.name, sent.commit, now
        repo.files = [file.path for file in sent.files]
        repo.save()
    else:
        profile, _ = Profile.objects.get_or_create(person=person)
        if sent.source == "cv":
            profile.cv_read_at = now
        else:
            profile.job_read_at, profile.job_fields = now, list(job_fields)[:4]
        profile.save()
    old = list(person.facts.filter(source=sent.source, repo=repo))
    own = {fact.quote for fact in old if fact.by_person and fact.quote}
    asked = {fact.quote: fact.asked_at for fact in old}
    person.facts.filter(source=sent.source, repo=repo, by_person=False).delete()
    room = MOST_FACTS - person.facts.count()
    new = [fact for fact in facts if fact.quote not in own][: max(0, room)]
    for position, fact in enumerate(new, 1):
        fact.person, fact.repo, fact.position = person, repo, position
        fact.asked_at = asked.get(fact.quote)
    Fact.objects.bulk_create(new)
