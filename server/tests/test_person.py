import pytest
from django.contrib.auth import get_user_model
from django.db import IntegrityError

from accounts.models import Person

pytestmark = pytest.mark.django_db


def test_person_is_the_user_model_and_signs_in_with_the_email() -> None:
    assert get_user_model() is Person
    person = Person.objects.create_user("Asha@Example.COM", name="Asha")
    assert Person.objects.get_by_natural_key("asha@example.com") == person
    assert not person.has_usable_password()


def test_two_people_cannot_share_an_email_in_another_spelling() -> None:
    Person.objects.create_user("asha@example.com")
    with pytest.raises(IntegrityError):
        Person.objects.create(email="ASHA@example.com")
