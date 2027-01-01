from collections.abc import Callable
from functools import wraps
from typing import Any

from allauth.headless.constants import Client
from allauth.headless.socialaccount.views import RedirectToProviderView
from allauth.socialaccount.providers.github.views import oauth2_callback as github_callback
from allauth.socialaccount.providers.google.views import oauth2_callback as google_callback
from django.http import HttpRequest, HttpResponse, HttpResponseBase
from django.urls import path

from config.access import everybody, few
from config.api import api
from config.problems import Problem


def limited(view: Callable[..., HttpResponseBase]) -> Callable[..., HttpResponseBase]:
    """The limit of the class 'open' for a view of the package. A person sees this answer."""

    @wraps(view)
    def run(request: HttpRequest, *args: Any, **kwargs: Any) -> HttpResponseBase:
        try:
            few(everybody)(request)
        except Problem as problem:
            text = f"Too many tries. Wait {problem.seconds} seconds and go back."
            headers = {"Retry-After": str(problem.seconds)}
            return HttpResponse(text, "text/plain", 429, headers=headers)
        return view(request, *args, **kwargs)

    return run


# The package has many more routes. We name the three that we use, one by one, so that a new
# version of it cannot open another one. The package finds the callbacks by their names.
urlpatterns = [
    path("api/", api.urls),
    path(
        "_allauth/browser/v1/auth/provider/redirect",
        limited(RedirectToProviderView.as_api_view(client=Client.BROWSER)),
    ),
    path("accounts/github/login/callback/", limited(github_callback), name="github_callback"),
    path("accounts/google/login/callback/", limited(google_callback), name="google_callback"),
]
