from django.http import HttpRequest
from ninja import NinjaAPI

from health.api import router as health
from jobs.api import router as jobs


def closed(request: HttpRequest) -> None:
    """The rule for a route without a rule: nobody gets in."""


api = NinjaAPI(title="Dvara", auth=closed, docs_url=None, openapi_url=None)
api.add_router("/health", health)
api.add_router("/jobs", jobs)
