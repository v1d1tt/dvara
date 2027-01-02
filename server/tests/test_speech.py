"""The spoken pieces of an answer: from the sound of the page to the text in the database."""

import base64
import io
import logging
import wave
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from functools import partial
from time import sleep
from typing import Any

import httpx
import pytest
from asgiref.sync import async_to_sync
from django.core.handlers.asgi import ASGIHandler
from django.db import connection
from django.utils import timezone

from accounts.models import Person
from ai.models import LISTENER, LISTENER_BACKUP, OWN_LISTENER
from content.library import cards
from interviews import speech
from interviews.models import Interview, SpeechPiece
from limits import budget, model_state
from limits.models import ModelState, Reservation, Used
from own_accounts.models import OwnAccount
from tests.conftest import MakePerson, browser
from tests.fake_ai import FakeAI, slow, status
from tests.room import Room
from tests.test_same_moment import together

pytestmark = pytest.mark.django_db(transaction=True)

# Real sound has no long pattern of letters. This one is easy to find again.
MARK = b"SOUND-OF-A-VOICE"


def wav(seconds: float = 2, rate: int = 16_000, channels: int = 1, width: int = 2) -> bytes:
    file = io.BytesIO()
    with wave.open(file, "wb") as sound:
        sound.setnchannels(channels)
        sound.setsampwidth(width)
        sound.setframerate(rate)
        size = int(seconds * rate) * channels * width
        sound.writeframes((MARK * (size // len(MARK) + 1))[:size])
    return file.getvalue()


@pytest.fixture
def room(make_person: MakePerson) -> Room:
    return Room(make_person("asha"))


def say(room: Room, number: int = 1, sound: bytes | None = None, turn: int = 0) -> httpx.Response:
    address = f"/api/interviews/{room.id}/speech?turn={turn or room.turn}&number={number}"
    return room.client.post(address, sound or wav(), "audio/wav")  # type: ignore[return-value]


def listener_calls(ai: FakeAI) -> list[tuple[str, dict[str, Any], httpx.Request]]:
    return [call for call in ai.calls if call[0] in (LISTENER, LISTENER_BACKUP)]


def test_gives_the_words_and_keeps_them(room: Room, ai: FakeAI) -> None:
    ai.words = "  Both threads\n wait. "
    answer = say(room, 3)
    assert (answer.status_code, answer.json()) == (200, {"number": 3, "text": "Both threads wait."})
    piece = SpeechPiece.objects.get()
    assert (piece.turn.number, piece.number, piece.text) == (1, 3, "Both threads wait.")
    assert (piece.seconds, piece.units, piece.model) == (2, 5, LISTENER)


def test_the_listener_gets_the_technical_words_of_the_question(room: Room, ai: FakeAI) -> None:
    say(room)
    [(_, body, _)] = listener_calls(ai)
    assert body["initial_prompt"].startswith("Interview. Words that can come: ")
    card = cards()[room.saved(1).question.topic]
    assert all(term in body["initial_prompt"] for term in card.terms)
    assert (body["language"], body["vad_filter"]) == ("en", True)
    assert body["condition_on_previous_text"] is False


def test_the_same_piece_again_costs_nothing(room: Room, ai: FakeAI) -> None:
    say(room)
    ai.words = "Other words."
    assert say(room).json()["text"] == "Both threads wait."
    assert len(listener_calls(ai)) == 1


def test_a_piece_that_someone_works_on_is_not_heard_twice(room: Room, ai: FakeAI) -> None:
    say(room)
    SpeechPiece.objects.update(text=None)
    assert (say(room).status_code, len(listener_calls(ai))) == (503, 1)
    SpeechPiece.objects.update(claimed_at=timezone.now() - speech.CLAIM_TTL - timedelta(seconds=1))
    assert (say(room).status_code, len(listener_calls(ai))) == (200, 2)


def test_the_smaller_listener_helps(room: Room, ai: FakeAI) -> None:
    ai.plays[LISTENER] = [status(500)]
    sound = wav()
    assert say(room, sound=sound).json()["text"] == "Both threads wait."
    [_, (model, _, request)] = listener_calls(ai)
    assert (model, request.content) == (LISTENER_BACKUP, sound)
    # Without a type, Cloudflare answers 400.
    assert request.headers["content-type"] == "application/octet-stream"
    assert SpeechPiece.objects.get().model == LISTENER_BACKUP


def test_a_slow_listener_does_not_hold_the_page(
    room: Room, ai: FakeAI, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("ai.listener.LIMIT", 0.05)
    ai.plays[LISTENER] = [slow(5)]
    assert say(room).status_code == 200
    assert [model for model, *_ in listener_calls(ai)] == [LISTENER, LISTENER_BACKUP]


def test_when_nobody_hears_the_page_can_send_it_again(room: Room, ai: FakeAI) -> None:
    ai.plays[LISTENER] = [status(500)]
    ai.plays[LISTENER_BACKUP] = [status(429)]
    answer = say(room)
    assert (answer.status_code, answer.json()["code"]) == (503, "listener")
    assert not SpeechPiece.objects.exists()
    ai.plays.clear()
    assert say(room).status_code == 200


def test_an_answer_in_a_wrong_form_is_a_failure(room: Room, ai: FakeAI) -> None:
    ai.plays[LISTENER] = [lambda _: httpx.Response(200, json={}, headers={"cf-ai-neurons": "3"})]
    say(room)
    piece = SpeechPiece.objects.get()
    assert (piece.model, piece.units) == (LISTENER_BACKUP, 3 + 5)


def test_silence_is_an_empty_text(room: Room, ai: FakeAI) -> None:
    ai.words = ""
    assert say(room).json() == {"number": 1, "text": ""}


@pytest.mark.parametrize(
    "sound",
    [
        b"no sound at all",
        wav(rate=48_000),
        wav(channels=2),
        wav(width=1),
        wav()[:-1000],
        wav() + bytes(1000),
        wav(seconds=21.5),
        wav(seconds=0),
    ],
    ids=["text", "rate", "stereo", "8 bit", "cut", "longer than it says", "too long", "empty"],
)
def test_takes_only_the_sound_of_our_page(room: Room, ai: FakeAI, sound: bytes) -> None:
    assert say(room, sound=sound).status_code == 422
    assert not listener_calls(ai)


def test_takes_no_big_body(room: Room, ai: FakeAI) -> None:
    assert say(room, sound=bytes(speech.MOST_BYTES + 1)).status_code == 413
    assert not listener_calls(ai)


def test_only_the_open_question_of_the_holder(
    room: Room, ai: FakeAI, make_person: MakePerson
) -> None:
    address = f"/api/interviews/{room.id}/speech?turn=1&number=1"
    for client in (browser(), browser(make_person("ben"))):
        assert client.post(address, wav(), "audio/wav").status_code in (401, 404)
    late = say(room, turn=2)
    assert (late.status_code, late.json()["state"]) == (409, "listening")
    room.post("end")
    assert say(room).status_code == 409
    assert not listener_calls(ai)


def test_nothing_is_heard_before_the_start(make_person: MakePerson, ai: FakeAI) -> None:
    room = Room(make_person("asha"), start=False)
    assert (say(room, turn=1).status_code, listener_calls(ai)) == (409, [])


def test_one_turn_has_a_limit_of_pieces(
    room: Room, ai: FakeAI, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(speech, "MOST_PIECES", 2)
    assert [say(room, number).status_code for number in (1, 2, 3, 2)] == [200, 200, 429, 200]
    assert say(room, 3).json()["code"] == "speech_full"
    assert len(listener_calls(ai)) == 2


def test_one_turn_has_a_limit_of_seconds(
    room: Room, ai: FakeAI, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(speech, "MOST_SECONDS", 5)
    sounds = [wav(3), wav(3), wav(2)]
    codes = [say(room, number, sound).status_code for number, sound in enumerate(sounds, 1)]
    assert codes == [200, 429, 200]


def test_a_page_that_opens_again_gets_the_words_of_the_open_question(room: Room) -> None:
    say(room, 2)
    say(room, 1)
    SpeechPiece.objects.filter(number=1).update(text=None)
    assert room.look()["turns"][0]["heard"] == [
        {"number": 1, "text": None},
        {"number": 2, "text": "Both threads wait."},
    ]
    room.answer()
    assert room.state["turns"][0]["heard"] == []


def test_the_sound_and_the_words_stay_out_of_the_logs_and_the_sound_out_of_the_database(
    room: Room, ai: FakeAI, caplog: pytest.LogCaptureFixture
) -> None:
    """Also when everything fails."""
    caplog.set_level(logging.DEBUG)
    sound = wav(20)
    ai.words = "Secret words"
    say(room, 1, sound)
    ai.plays[LISTENER] = ai.plays[LISTENER_BACKUP] = [status(500)]
    say(room, 2, sound)
    say(room, 3, sound[:-10])
    ai.plays[LISTENER] = [lambda _: RuntimeError("a bug")]
    room.client.raise_request_exception = False
    assert say(room, 4, sound).status_code == 500
    logs = caplog.text + "".join(str(record.__dict__) for record in caplog.records)
    assert "heard result=ok" in logs
    for secret in (MARK, base64.b64encode(MARK[:12]), b"Secret words"):
        assert secret.decode() not in logs
    with connection.cursor() as cursor:
        cursor.execute("SELECT tablename FROM pg_tables WHERE schemaname = 'public'")
        for (table,) in cursor.fetchall():
            rows = f'SELECT count(*) FROM "{table}" t WHERE t::text LIKE %s'  # noqa: S608
            cursor.execute(rows, [f"%{MARK.decode()}%"])
            assert cursor.fetchone() == (0,), table


def test_the_server_keeps_the_sound_in_memory() -> None:
    """Above a size, Django writes a body to a file."""
    parts = [bytes(speech.MOST_BYTES // 2)] * 2

    async def receive() -> Any:
        return {"type": "http.request", "body": parts.pop(), "more_body": bool(parts)}

    body: Any = async_to_sync(ASGIHandler().read_body)(receive)
    assert not parts
    assert body._rolled is False
    body.close()


# The units (ADR 0005)


def fill(units: float) -> None:
    """So many units of the students are used today."""
    Used.objects.update_or_create(day=budget.today(), group="students", defaults={"units": units})


def test_each_piece_counts_for_the_day_and_for_the_interview(room: Room, ai: FakeAI) -> None:
    say(room, 1)
    ai.words = ""  # Cloudflare counts a cough too.
    say(room, 2)
    assert Used.objects.get().units == 10
    assert Reservation.objects.get().used == 10


def test_units_count_also_when_the_interview_ended_in_the_meantime(room: Room, ai: FakeAI) -> None:
    def end(body: object) -> float:
        def delete() -> None:
            room.client.delete(f"/api/interviews/{room.id}")
            connection.close()

        with ThreadPoolExecutor() as other_server:
            other_server.submit(delete).result()
        return 0.0

    ai.plays[LISTENER] = [end]
    say(room)
    assert not SpeechPiece.objects.exists()
    assert Used.objects.get().units == 5


def test_the_first_piece_reserves_the_units_of_an_interview_by_voice(
    room: Room, ai: FakeAI
) -> None:
    assert Reservation.objects.get().amount == budget.amount("short")
    say(room)
    assert Reservation.objects.get().amount == budget.amount("short", by_voice=True)


def test_without_units_for_the_voice_the_person_can_type(room: Room, ai: FakeAI) -> None:
    fill(budget.STUDENTS.units - budget.amount("short"))
    answer = say(room)
    assert (answer.status_code, answer.json()["code"]) == (429, "voice_pot_empty")
    assert answer.json()["seconds"] > 0
    assert (listener_calls(ai), SpeechPiece.objects.count()) == ([], 0)
    assert room.answer() == 200


def test_an_interview_that_has_its_units_goes_on_in_an_empty_pot(room: Room, ai: FakeAI) -> None:
    say(room, 1)
    fill(budget.STUDENTS.units)
    assert say(room, 2).status_code == 200


def test_the_start_knows_who_speaks(make_person: MakePerson) -> None:
    asha = make_person("asha")
    room = Room(asha, start=False)
    asha.voice_on = True
    asha.save()
    fill(budget.STUDENTS.units - budget.amount("short"))
    answer = room.client.post(f"/api/interviews/{room.id}/start")
    assert (answer.status_code, answer.json()["code"]) == (429, "voice_pot_empty")
    fill(0)
    assert room.post("start") == 200
    assert Reservation.objects.get().amount == budget.amount("short", by_voice=True)


def test_a_listener_that_is_down_rests(room: Room, ai: FakeAI) -> None:
    ai.plays[LISTENER] = [status(500)]
    for number in (1, 2, 3):
        say(room, number)
    assert model_state.down() == {LISTENER}
    before = len(listener_calls(ai))
    say(room, 4)
    assert [model for model, *_ in listener_calls(ai)[before:]] == [LISTENER_BACKUP]


def connect(person: Person) -> None:
    account = OwnAccount(person=person)
    account.hide("sk-made-up-key")
    account.save()


def test_an_own_account_hears_its_own_pieces(make_person: MakePerson, ai: FakeAI) -> None:
    asha = make_person("asha")
    connect(asha)
    room = Room(asha)
    fill(budget.STUDENTS.units)  # The empty pot does not matter.
    assert say(room).json()["text"] == "Both threads wait."
    [(_, body, request)] = ai.calls
    assert str(request.url) == "https://openrouter.ai/api/v1/audio/transcriptions"
    assert request.headers["authorization"] == "Bearer sk-made-up-key"
    assert (body["model"], body["language"]) == (OWN_LISTENER, "en")
    assert body["provider"] == {"data_collection": "deny", "zdr": True}
    assert body["prompt"].startswith("Interview. Words that can come: ")
    assert base64.b64decode(body["input_audio"]["data"]) == wav()
    assert Used.objects.get().units == budget.STUDENTS.units
    assert SpeechPiece.objects.get().units == 0
    assert not Reservation.objects.exists()


def test_an_own_account_never_falls_back_to_the_free_units(
    make_person: MakePerson, ai: FakeAI
) -> None:
    asha = make_person("asha")
    connect(asha)
    room = Room(asha)
    ai.plays[OWN_LISTENER] = [status(402)]
    assert (say(room).status_code, len(ai.calls)) == (503, 1)
    OwnAccount.objects.all().delete()
    assert (say(room).status_code, len(ai.calls)) == (503, 1)
    assert not Used.objects.exists()
    assert not ModelState.objects.exists()


def test_one_interview_has_a_limit_of_seconds(room: Room, ai: FakeAI) -> None:
    """Each turn alone would fit."""
    most = Interview.objects.get().seconds_limit + speech.MOST_SECONDS
    say(room)
    SpeechPiece.objects.update(seconds=most - 2)
    room.answer()
    assert say(room, sound=wav(2)).status_code == 200
    answer = say(room, 2, wav(0.5))
    assert (answer.status_code, answer.json()["code"]) == (429, "speech_full")
    assert len(listener_calls(ai)) == 2


def test_pieces_at_the_same_moment_keep_the_limit_of_the_interview(
    room: Room, ai: FakeAI, monkeypatch: pytest.MonkeyPatch
) -> None:
    interview = Interview.objects.get()
    say(room)
    SpeechPiece.objects.update(seconds=interview.seconds_limit + speech.MOST_SECONDS - 5)
    room.answer()

    def slow_cards() -> Any:
        """After the row is written and before the others can see it."""
        sleep(0.1)
        return cards()

    monkeypatch.setattr(speech, "cards", slow_cards)

    def claim(number: int) -> int:
        return int(speech.claim(interview.id, room.turn, number, 2) == "full")

    # Two of the four fit.
    assert sum(together(*(partial(claim, number) for number in (1, 2, 3, 4)))) == 2
    assert SpeechPiece.objects.filter(turn__number=room.turn).count() == 2


def test_a_visitor_only_types(ai: FakeAI) -> None:
    client = browser()
    made = client.post("/api/trial", {"type": "concepts"}, "application/json").json()
    before = Used.objects.count()
    answer = client.post(f"/api/interviews/{made['id']}/speech?turn=1&number=1", wav(), "audio/wav")
    assert (answer.status_code, answer.json()["code"]) == (403, "typing_only")
    assert (ai.calls, SpeechPiece.objects.count(), Used.objects.count()) == ([], 0, before)


def test_a_piece_of_a_dead_server_is_forgotten_and_its_number_is_free(room: Room) -> None:
    say(room, 1)
    say(room, 2)
    SpeechPiece.objects.filter(number=2).update(text=None)
    assert [one["number"] for one in room.look()["turns"][0]["heard"]] == [1, 2]
    old = timezone.now() - speech.CLAIM_TTL - timedelta(seconds=1)
    SpeechPiece.objects.filter(number=2).update(claimed_at=old)
    assert [one["number"] for one in room.look()["turns"][0]["heard"]] == [1]
    assert say(room, 2).status_code == 200
    assert [one["text"] for one in room.look()["turns"][0]["heard"]] == ["Both threads wait."] * 2
