from datetime import timedelta

from django.http import HttpRequest
from django.utils import timezone
from ninja import Router, Schema

from accounts.models import Session
from ai.check import check_all
from config.access import job
from hiring import invites
from interviews.graph import in_database
from interviews.graph_tables import delete_lost_threads
from interviews.steps import delete_old_trials, end_old
from limits import budget, model_state
from limits.models import Count, Reservation, Start
from own_accounts.models import Connecting
from own_accounts.openrouter import LIFE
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
    trials: int
    # 180 days after their interview.
    candidates: int
    test_runs: int
    starts: int
    counts: int


@router.get("/delete-old", response=Deleted)
def delete_old(request: HttpRequest) -> Deleted:
    now = timezone.now()
    sessions, _ = Session.objects.filter(expire_date__lt=now).delete()
    old_invites = MemberInvite.objects.filter(ends_at__lt=now - KEEP_ENDED_INVITES)
    member_invites, _ = old_invites.delete()
    ended_interviews = end_old()
    trials = delete_old_trials()
    candidates, test_runs = invites.delete_old()
    Reservation.objects.filter(lives_until__lt=now - timedelta(days=1)).delete()
    Connecting.objects.filter(began_at__lt=now - LIFE).delete()
    # The hashes of the network addresses are in both.
    starts, _ = Start.objects.filter(day__lt=budget.today()).delete()
    counts, _ = Count.objects.filter(minute__lt=now - timedelta(minutes=5)).delete()
    return Deleted(
        sessions=sessions,
        member_invites=member_invites,
        graph_rows=delete_lost_threads(),
        ended_interviews=ended_interviews,
        trials=trials,
        candidates=candidates,
        test_runs=test_runs,
        starts=starts,
        counts=counts,
    )


class CheckedModel(Schema):
    model: str
    works: bool
    ms: int | None


@router.get("/check-models", response=list[CheckedModel])
async def check_models(request: HttpRequest) -> list[CheckedModel]:
    found = await check_all()
    for one in found:
        await in_database(model_state.checked, one.model, one.failures, one.ms)
        await in_database(budget.spend, None, "practice", one.units)
    return [CheckedModel(model=one.model, works=one.ms is not None, ms=one.ms) for one in found]
