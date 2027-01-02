import logging

from django.conf import settings
from django.db import IntegrityError
from django.http import Http404, HttpRequest, HttpResponse
from ninja import NinjaAPI
from ninja.errors import AuthenticationError, HttpError, ValidationError

from accounts.api import me, sign_in
from config.access import closed
from config.problems import Problem
from health.api import router as health
from hiring.api import of_a_team as openings_of_a_team
from hiring.api import openings
from hiring.candidate_api import router as candidate
from hiring.invite_api import of_an_opening
from hiring.invite_api import router as candidate_invites
from interviews.api import router as interviews
from interviews.api import trial
from jobs.api import router as jobs
from limits.api import router as budget
from own_accounts.api import mine, of_a_team
from practice.api import router as practice
from reports.api import router as reports
from teams.api import invites, teams

api = NinjaAPI(title="Dvara", auth=closed, docs_url=None, openapi_url=None)
api.add_router("/health", health)
api.add_router("/sign-in", sign_in)
api.add_router("/me/own-account", mine)
api.add_router("/me", me)
api.add_router("/teams", of_a_team)
api.add_router("/teams", teams)
api.add_router("/teams", openings_of_a_team)
api.add_router("/openings", openings)
api.add_router("/openings", of_an_opening)
api.add_router("/invites", candidate_invites)
api.add_router("/candidate", candidate)
api.add_router("/member-invites", invites)
api.add_router("/budget", budget)
api.add_router("/trial", trial)
api.add_router("/interviews", interviews)
api.add_router("/interviews", reports)
api.add_router("/practice", practice)
api.add_router("/jobs", jobs)

if not settings.LIVE:
    # Anybody could sign in as anybody. So this route does not exist on the host, also not on a
    # preview: a preview holds a copy of the live data.
    from accounts.local_sign_in import router as local_sign_in

    api.add_router("/test-sign-in", local_sign_in)


def answer(request: HttpRequest, status: int, code: str, **more: object) -> HttpResponse:
    return api.create_response(request, {"code": code, **more}, status=status)


@api.exception_handler(Problem)
def on_problem(request: HttpRequest, error: Problem) -> HttpResponse:
    if error.seconds is None:
        return answer(request, error.status, error.code)
    response = answer(request, error.status, error.code, seconds=error.seconds)
    response.headers["Retry-After"] = str(error.seconds)
    return response


@api.exception_handler(AuthenticationError)
def on_signed_out(request: HttpRequest, error: AuthenticationError) -> HttpResponse:
    return answer(request, 401, "sign_in")


@api.exception_handler(ValidationError)
def on_wrong_input(request: HttpRequest, error: ValidationError) -> HttpResponse:
    # Only the names of the fields: the answer never repeats what came in.
    fields = sorted({str(one["loc"][-1]) for one in error.errors})
    return answer(request, 422, "input", fields=fields)


@api.exception_handler(Http404)
def on_not_found(request: HttpRequest, error: Http404) -> HttpResponse:
    return answer(request, 404, "not_found")


@api.exception_handler(HttpError)
def on_http_error(request: HttpRequest, error: HttpError) -> HttpResponse:
    return answer(request, error.status_code, "bad_request")


@api.exception_handler(IntegrityError)
def on_broken_rule(request: HttpRequest, error: IntegrityError) -> HttpResponse:
    """A rule in the database stopped a write, because something else changed in the same moment."""
    logging.getLogger(__name__).warning("The database refused a write: %s", type(error).__name__)
    return answer(request, 409, "try_again")
