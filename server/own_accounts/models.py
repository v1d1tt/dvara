import uuid
from typing import ClassVar

from django.db import models
from django.db.models import Q

from accounts.models import Person, Session
from own_accounts.secret import decrypt, encrypt
from teams.models import Team


class OwnAccount(models.Model):
    """The OpenRouter account of a person or a team. The key is encrypted."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    person = models.OneToOneField(
        Person, null=True, on_delete=models.CASCADE, related_name="own_account"
    )
    team = models.OneToOneField(
        Team, null=True, on_delete=models.CASCADE, related_name="own_account"
    )
    encrypted_key = models.BinaryField()
    last_four = models.CharField(max_length=4)
    connected_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints: ClassVar = [
            models.CheckConstraint(
                condition=Q(person=None, team__isnull=False) | Q(person__isnull=False, team=None),
                name="own_account_has_one_owner",
            ),
        ]

    def __str__(self) -> str:
        return str(self.id)

    @property
    def _place(self) -> str:
        return f"{self.id} {self.person_id} {self.team_id}"

    def hide(self, key: str) -> None:
        self.encrypted_key = encrypt(key, self._place)
        self.last_four = key[-4:]

    def key(self) -> str | None:
        """None: it cannot be read any more. The owner must connect the account again."""
        return decrypt(bytes(self.encrypted_key), self._place)


class Connecting(models.Model):
    """One way to OpenRouter and back. It ends with the session that began it."""

    # Only the hash of the random value in the return address.
    value_hash = models.CharField(max_length=64, primary_key=True)
    # A new try replaces the old one.
    session = models.OneToOneField(Session, on_delete=models.CASCADE, related_name="connecting")
    # Empty: the account is for the person of the session.
    team = models.ForeignKey(Team, null=True, on_delete=models.CASCADE, related_name="+")
    # OpenRouter gives the key only to somebody who knows it (PKCE).
    verifier = models.CharField(max_length=64)
    began_at = models.DateTimeField()

    def __str__(self) -> str:
        return str(self.session_id)
