"""The spoken pieces of an answer. The sound goes from the request to the listener and nowhere else.
The row of a piece holds its text, its length and what it used."""

import io
import wave
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import timedelta
from typing import Literal
from uuid import UUID, uuid4

from django.db import transaction
from django.db.models import Count, Sum
from django.utils import timezone

from ai.listener import BACKUP_LIMIT, LIMIT, Heard, NobodyHeard, hear
from ai.models import Mode
from content.library import cards
from interviews.graph import in_database
from interviews.models import Interview, SpeechPiece, Turn
from interviews.rules import longer
from interviews.steps import key_of, newest_turn
from interviews.work import finish_anyway
from limits import budget, model_state

MOST_BYTES = 700_000
RATE = 16_000
LONGEST = 21.0  # seconds. The page cuts after 20 s.
# For one turn. So a page that never stops to send cannot use up the units of a day.
MOST_SECONDS = 6 * 60
MOST_PIECES = 40
# Later than this, the server that worked on the piece is gone.
CLAIM_TTL = timedelta(seconds=LIMIT + BACKUP_LIMIT + 5)

type No = Literal["late", "full", "busy"]


class NoWav(ValueError):
    """Not the form that the page sends."""


def seconds_of(wav: bytes) -> float:
    """The length of a real WAV: 16 kHz, one channel, 16 bit, and as long as its head says."""
    try:
        with wave.open(io.BytesIO(wav)) as sound:
            form = (sound.getframerate(), sound.getnchannels(), sound.getsampwidth())
            frames: int = sound.getnframes()
            is_whole = len(sound.readframes(frames)) == frames * 2
    except (wave.Error, EOFError):
        raise NoWav from None
    seconds: float = frames / RATE
    if form != (RATE, 1, 2) or not is_whole or len(wav) > frames * 2 + 100:
        raise NoWav
    if not 0 < seconds <= LONGEST:
        raise NoWav
    return seconds


@dataclass(frozen=True)
class Claimed:
    piece: int
    claim: UUID
    terms: list[str]
    mode: Mode
    # The own account that pays. None: the free units. Empty: it is not connected any more.
    key: str | None


@transaction.atomic
def is_open(interview_id: UUID, turn_number: int) -> bool:
    return _open_turn(interview_id, turn_number) is not None


def _open_turn(interview_id: UUID, number: int) -> Turn | None:
    interview = Interview.objects.select_for_update().filter(id=interview_id).first()
    if interview is None or interview.state != Interview.State.LISTENING:
        return None
    if interview.ends_at <= timezone.now():
        return None
    turn = newest_turn(interview)
    return turn if turn.number == number else None


@transaction.atomic
def claim(
    interview_id: UUID, turn_number: int, number: int, seconds: float
) -> Claimed | SpeechPiece | No:
    """Keeps a place for the piece before any model hears it. So the same piece, sent many times at
    once, costs one call. A row means: this piece has its text already."""
    turn = _open_turn(interview_id, turn_number)
    if turn is None:
        return "late"
    now = timezone.now()
    piece = turn.pieces.filter(number=number).first()
    if piece and piece.text is not None:
        return piece
    if piece and piece.claimed_at > now - CLAIM_TTL:
        return "busy"
    extra = turn.interview.extra_time
    most_seconds, most_pieces = longer(MOST_SECONDS, extra), longer(MOST_PIECES, extra)
    used = turn.pieces.exclude(number=number).aggregate(count=Count("id"), seconds=Sum("seconds"))
    if used["count"] >= most_pieces or (used["seconds"] or 0) + seconds > most_seconds:
        return "full"
    # The units are reserved for the whole interview. So 15 turns cannot use 6 minutes each.
    others = SpeechPiece.objects.filter(turn__interview=turn.interview)
    if piece:
        others = others.exclude(id=piece.id)
    spoken = others.aggregate(seconds=Sum("seconds"))["seconds"] or 0
    if spoken + seconds > turn.interview.seconds_limit + most_seconds:
        return "full"
    if not turn.interview.own_account:
        budget.keep_for_voice(turn.interview)
    piece = piece or SpeechPiece(turn=turn, number=number)
    piece.seconds, piece.claim, piece.claimed_at = seconds, uuid4(), now
    piece.save()
    card = cards().get(turn.question.topic)
    interview = turn.interview
    key = (key_of(interview) or "") if interview.own_account else None
    mode: Mode = interview.mode  # type: ignore[assignment]
    return Claimed(piece.id, piece.claim, card.terms if card else [], mode, key)


def save(claimed: Claimed, heard: Heard) -> None:
    mine = SpeechPiece.objects.filter(id=claimed.piece, claim=claimed.claim)
    # PostgreSQL takes no zero character in a text.
    text = heard.text.replace("\0", "")
    mine.update(text=text, model=heard.model, units=heard.units)


def give_back(claimed: Claimed) -> None:
    """Nobody heard the piece. The page can send it again at once."""
    SpeechPiece.objects.filter(id=claimed.piece, claim=claimed.claim, text=None).delete()


@dataclass(frozen=True)
class Words:
    text: str


async def count(
    interview_id: UUID, place: Claimed, units: float, failed: Sequence[str], worked: str = ""
) -> None:
    """Right after the call: the units are gone also when the answer came too late. An own account
    uses none and says nothing about our models."""
    if place.key is None:
        await in_database(budget.spend, interview_id, place.mode, units)
        await in_database(model_state.saw, failed, worked)


async def listen(
    interview_id: UUID, turn: int, number: int, wav: bytes, seconds: float
) -> Words | No:
    """The words of the piece. It goes on when the page leaves, so that a second try finds them."""

    async def work() -> Words | No:
        place = await in_database(claim, interview_id, turn, number, seconds)
        if isinstance(place, SpeechPiece):
            return Words(place.text or "")
        if not isinstance(place, Claimed):
            return place
        try:
            down = () if place.key is not None else await in_database(model_state.down)
            try:
                heard = await hear(wav, seconds, place.terms, place.key, down)
            except NobodyHeard as error:
                await count(interview_id, place, error.units, error.failed)
                raise
            await count(interview_id, place, heard.units, heard.failed, heard.model)
        except BaseException:
            await in_database(give_back, place)
            raise
        await in_database(save, place, heard)
        return Words(heard.text)

    return await finish_anyway(work())
