"""Encrypts the key of an own account (ADR 0009).

AES-256-GCM with a key that comes from `SECRET_KEY`. The place of the text (its row and its owner)
is bound to it: a text that somebody copies to another row cannot be read there.
"""

import os
from functools import cache

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.hashes import SHA256
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from django.conf import settings

LABEL = b"dvara own account 1"  # No other part of the code may use this label.
NONCE = 12  # bytes


@cache
def _cipher(secret: str) -> AESGCM:
    return AESGCM(HKDF(SHA256(), 32, salt=None, info=LABEL).derive(secret.encode()))


def encrypt(text: str, place: str) -> bytes:
    nonce = os.urandom(NONCE)
    return nonce + _cipher(settings.SECRET_KEY).encrypt(nonce, text.encode(), place.encode())


def decrypt(data: bytes, place: str) -> str | None:
    """None: it is not for this place, somebody changed it, or `SECRET_KEY` is a new one."""
    try:
        cipher = _cipher(settings.SECRET_KEY)
        return cipher.decrypt(data[:NONCE], data[NONCE:], place.encode()).decode()
    except (InvalidTag, ValueError):
        return None
