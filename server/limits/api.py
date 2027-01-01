from datetime import datetime

from django.core.cache import cache
from django.http import HttpRequest
from django.utils import timezone
from ninja import Router, Schema

from limits import budget

router = Router(tags=["budget"])


class BudgetOut(Schema):
    """If a new start gets units now. The pages ask before they offer one."""

    students: bool
    visitors: bool
    # At this moment the units of a new day are there.
    new_at: datetime


@router.get("", auth=None, response=BudgetOut)
def show_budget(request: HttpRequest) -> BudgetOut:
    saved: BudgetOut | None = cache.get("budget")
    if saved is None or saved.new_at <= timezone.now():
        saved = BudgetOut(
            students=budget.has_room("students", budget.amount("short")),
            visitors=budget.has_room("visitors", budget.amount("one")),
            new_at=budget.next_day(),
        )
        cache.set("budget", saved, 60)
    return saved
