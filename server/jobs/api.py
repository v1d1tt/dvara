from django.conf import settings
from django.contrib.sessions.models import Session
from django.http import HttpRequest
from django.utils import timezone
from django.utils.crypto import constant_time_compare
from ninja import Router, Schema
from ninja.security import HttpBearer


class JobSecret(HttpBearer):
    """The host sends this secret with each scheduled call."""

    def authenticate(self, request: HttpRequest, token: str) -> bool:
        return bool(settings.CRON_SECRET) and constant_time_compare(token, settings.CRON_SECRET)


router = Router(tags=["jobs"], auth=JobSecret())


class Deleted(Schema):
    sessions: int


@router.get("/delete-old", response=Deleted)
def delete_old(request: HttpRequest) -> Deleted:
    count, _ = Session.objects.filter(expire_date__lt=timezone.now()).delete()
    return Deleted(sessions=count)
