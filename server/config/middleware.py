from collections.abc import Callable
from typing import Any

from django.http import (
    HttpRequest,
    HttpResponse,
    HttpResponseForbidden,
    HttpResponseRedirect,
    JsonResponse,
)
from django.middleware.csrf import CsrfViewMiddleware
from django.utils.deprecation import MiddlewareMixin


class NoStore(MiddlewareMixin):
    """No browser and no server on the way keeps an answer of ours: most hold personal data."""

    def process_response(self, request: HttpRequest, response: HttpResponse) -> HttpResponse:
        response.headers["Cache-Control"] = "no-store"
        return response


def _any_view(request: HttpRequest) -> HttpResponse:
    """Stands for a view without `csrf_exempt`. Nobody calls it."""
    raise NotImplementedError


class CsrfForEveryWrite(CsrfViewMiddleware):
    """Checks every write. Django Ninja marks all its views as exempt, so the normal check
    would let them through. Here a view cannot opt out."""

    def process_view(
        self,
        request: HttpRequest,
        callback: Callable[..., Any],
        callback_args: tuple[Any, ...],
        callback_kwargs: dict[str, Any],
    ) -> HttpResponseForbidden | None:
        return super().process_view(request, _any_view, callback_args, callback_kwargs)


def csrf_failed(request: HttpRequest, reason: str = "") -> HttpResponse:
    if request.path.startswith("/_allauth/"):  # A normal form: the person sees this answer.
        return HttpResponseRedirect("/sign-in?error=try_again")
    return JsonResponse({"code": "csrf"}, status=403)
