"""A sign-in without GitHub and Google, for a computer and for the tests.

config/api.py adds this route only outside the host.
"""

from django.contrib.auth import login
from django.http import HttpRequest
from ninja import Router, Status

from accounts.models import Person
from config.schemas import Input, Line

router = Router(tags=["test"])


class LocalSignIn(Input):
    email: Line


@router.post("", auth=None, response={204: None}, include_in_schema=False)
def sign_in_for_a_test(request: HttpRequest, body: LocalSignIn) -> Status[None]:
    email = body.email.lower()
    person = Person.objects.filter(email=email).first() or Person.objects.create_user(email)
    login(request, person)
    return Status(204, None)
