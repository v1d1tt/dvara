import uuid
from typing import ClassVar

from django.contrib.auth.models import AbstractBaseUser, BaseUserManager
from django.contrib.sessions.base_session import AbstractBaseSession
from django.db import models
from django.db.models.functions import Lower


class PersonManager(BaseUserManager["Person"]):
    def create_user(self, email: str, name: str = "") -> "Person":
        person = self.model(email=email.lower(), name=name)
        person.set_unusable_password()  # Dvara has no passwords (ADR 0009).
        person.save(using=self._db)
        return person


class Person(AbstractBaseUser):
    """Somebody with an account."""

    # Random, so that nobody can count the people or guess the next one from an address.
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    email = models.EmailField(unique=True)
    name = models.CharField(max_length=80, blank=True)
    # A name of the IANA list, for example `Asia/Kolkata`. Empty means: not chosen yet.
    time_zone = models.CharField(max_length=64, blank=True, db_default="")
    # When the person said '18 or older'.
    adult_confirmed_at = models.DateTimeField(null=True, blank=True)
    # If the judge at Google may read the answers of the own practice. The person can turn it off.
    google_service = models.BooleanField(default=True, db_default=True)
    # How the person does an interview. The page remembers it for the next one.
    voice_on = models.BooleanField(default=False, db_default=False)
    # delia, aditya, or device: the own voice of the computer or phone. Empty: not chosen yet.
    voice = models.CharField(max_length=6, blank=True, db_default="")
    # No countdown after a silence. Some people need longer pauses.
    only_i_end = models.BooleanField(default=False, db_default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    objects: ClassVar[PersonManager] = PersonManager()

    USERNAME_FIELD = "email"

    class Meta:
        constraints: ClassVar = [
            models.CheckConstraint(
                condition=models.Q(email=Lower("email")), name="person_email_is_lower_case"
            ),
        ]

    def __str__(self) -> str:
        return self.email

    @property
    def is_complete(self) -> bool:
        """Until the first sign-in is complete, the person is a newcomer."""
        return bool(self.name) and self.adult_confirmed_at is not None


class Session(AbstractBaseSession):
    """A session that knows its person. So 'sign out everywhere' and deleting the account find
    it. It holds no IP address and no browser name."""

    person = models.ForeignKey(Person, null=True, on_delete=models.CASCADE, related_name="sessions")

    class Meta(AbstractBaseSession.Meta):
        abstract = False
