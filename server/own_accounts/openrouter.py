"""Connects an own account: OAuth with PKCE (https://openrouter.ai/docs, read on 2027-01-02)."""

import base64
import hashlib
import secrets
from datetime import timedelta
from urllib.parse import urlencode
from uuid import UUID

import httpx
from django.conf import settings
from django.db import transaction
from django.http import HttpRequest
from django.utils import timezone

from own_accounts.models import Connecting

ADDRESS = "https://openrouter.ai"
WAY_BACK = "/api/me/own-account/callback"
LIFE = timedelta(minutes=10)  # A code of OpenRouter lives as long.
LIMIT = 15.0  # seconds


class NotConnected(Exception):
    """OpenRouter gave no key. The person can try again."""


def _hash(text: str) -> str:
    return hashlib.sha256(text.encode()).hexdigest()


def begin(request: HttpRequest, team: UUID | None = None) -> str:
    """The address at OpenRouter to which the browser goes. Our own random value stands in the way
    back, so nobody can send a person back with the code of a stranger."""
    value, verifier = secrets.token_urlsafe(32), secrets.token_urlsafe(32)
    session = request.session.session_key or ""
    with transaction.atomic():
        Connecting.objects.filter(session_id=session).delete()
        Connecting.objects.create(
            value_hash=_hash(value),
            session_id=session,
            team_id=team,
            verifier=verifier,
            began_at=timezone.now(),
        )
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode()
    way_back = request.build_absolute_uri(f"{WAY_BACK}?{urlencode({'value': value})}")
    query = {
        "callback_url": way_back,
        "code_challenge": challenge.rstrip("="),
        "code_challenge_method": "S256",
        "key_label": "Dvara",
    }
    return f"{settings.AI_ADDRESS or ADDRESS}/auth?{urlencode(query)}"


def take(request: HttpRequest, value: str) -> Connecting | None:
    """The try that belongs to this return, and only once. None: another session began it, it came
    back before, or it is too old."""
    with transaction.atomic():
        mine = Connecting.objects.select_for_update().filter(
            value_hash=_hash(value), session_id=request.session.session_key
        )
        found = mine.first()
        if found is None:
            return None
        Connecting.objects.filter(value_hash=found.value_hash).delete()
    return found if found.began_at > timezone.now() - LIFE else None


def key_for(code: str, verifier: str) -> str:
    """Changes the code into a key. An error never holds the code, the verifier or the key."""
    body = {"code": code, "code_verifier": verifier, "code_challenge_method": "S256"}
    try:
        answer = httpx.post(
            f"{settings.AI_ADDRESS or ADDRESS}/api/v1/auth/keys", json=body, timeout=LIMIT
        )
        key = answer.json()["key"] if answer.status_code == 200 else None
    except (httpx.HTTPError, ValueError, KeyError, TypeError):
        raise NotConnected from None
    if not isinstance(key, str) or not (16 <= len(key) <= 500 and key.isascii()):
        raise NotConnected
    return key
