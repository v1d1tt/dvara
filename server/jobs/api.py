from datetime import timedelta

from django.http import HttpRequest
from django.utils import timezone
from ninja import Router, Schema

from accounts.models import Session
from config.access import job
from interviews.graph_tables import delete_lost_threads
from interviews.steps import end_old
from teams.models import MemberInvite

router = Router(tags=["jobs"], auth=job)

# The privacy page names this number.
KEEP_ENDED_INVITES = timedelta(days=30)


class Deleted(Schema):
    sessions: int
    member_invites: int
    graph_rows: int
    # Not deleted: interviews that ended because their last day has passed.
    ended_interviews: int


@router.get("/delete-old", response=Deleted)
def delete_old(request: HttpRequest) -> Deleted:
    now = timezone.now()
    sessions, _ = Session.objects.filter(expire_date__lt=now).delete()
    old_invites = MemberInvite.objects.filter(ends_at__lt=now - KEEP_ENDED_INVITES)
    member_invites, _ = old_invites.delete()
    ended_interviews = end_old()
    return Deleted(
        sessions=sessions,
        member_invites=member_invites,
        graph_rows=delete_lost_threads(),
        ended_interviews=ended_interviews,
    )
