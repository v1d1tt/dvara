"""Our rules for the sign-in with GitHub and Google. The package does the rest (ADR 0009)."""

from typing import Any, Literal

from allauth.account.adapter import DefaultAccountAdapter
from allauth.account.models import EmailAddress
from allauth.core.exceptions import ImmediateHttpResponse
from allauth.socialaccount.adapter import DefaultSocialAccountAdapter
from allauth.socialaccount.models import SocialAccount, SocialApp, SocialLogin
from allauth.socialaccount.providers.base.constants import AuthProcess
from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.db.models.signals import pre_save
from django.dispatch import receiver
from django.http import HttpRequest, HttpResponseRedirect
from django.utils.http import url_has_allowed_host_and_scheme

from accounts.models import Person
from config.schemas import is_visible

Way = Literal["github", "google"]
WAYS: tuple[Way, ...] = ("github", "google")


def is_ready(way: Way) -> bool:
    return bool(settings.SOCIALACCOUNT_PROVIDERS[way]["APPS"])


def refuse(code: str) -> ValidationError:
    """The package sends the person back to our page with `?error=<code>`."""
    return ValidationError(code, code=code)


class AccountAdapter(DefaultAccountAdapter):
    def is_safe_url(self, url: str) -> bool:
        # The package also takes every host of ALLOWED_HOSTS. The way back is a path, nothing else.
        return url.startswith("/") and url_has_allowed_host_and_scheme(url, allowed_hosts=None)


class SignInAdapter(DefaultSocialAccountAdapter):
    def get_app(self, request: HttpRequest, provider: str, client_id: str | None = None) -> Any:
        try:
            return super().get_app(request, provider, client_id)
        except SocialApp.DoesNotExist:
            # Also for somebody who opens the callback directly. Without this it is an error 500.
            raise ImmediateHttpResponse(HttpResponseRedirect("/sign-in?error=not_ready")) from None

    def populate_user(
        self, request: HttpRequest, sociallogin: SocialLogin, data: dict[str, Any]
    ) -> Person:
        """The name is only a proposal: the person sees it at the first sign-in."""
        person: Person = sociallogin.user
        name = data.get("name") or f"{data.get('first_name') or ''} {data.get('last_name') or ''}"
        person.name = "".join(filter(is_visible, name)).strip()[:80].strip()
        return person

    def pre_social_login(self, request: HttpRequest, sociallogin: SocialLogin) -> None:
        way = sociallogin.account.provider
        if sociallogin.state.get("process") == AuthProcess.CONNECT:
            check_connect(request, sociallogin)
            return
        if sociallogin.is_existing:
            return
        email = confirmed_email(sociallogin)
        if email is None:
            raise refuse(f"no_email_{way}")
        if person := Person.objects.filter(email=email).first():
            raise refuse(email_taken(person))
        # Only this one address is saved. GitHub sends all addresses of the person.
        sociallogin.email_addresses = [EmailAddress(email=email, verified=True, primary=True)]
        sociallogin.user.email = email

    def save_user(self, request: HttpRequest, sociallogin: SocialLogin, form: Any = None) -> Person:
        try:
            with transaction.atomic():
                person: Person = super().save_user(request, sociallogin, form)
                return person
        except IntegrityError:
            # The same person came back from both providers at the same moment.
            raise refuse("try_again") from None


def check_connect(request: HttpRequest, sociallogin: SocialLogin) -> None:
    if not request.user.is_authenticated:
        raise refuse("signed_out")
    if not request.user.is_complete:
        raise refuse("finish_first")
    mine = SocialAccount.objects.filter(
        user=request.user, provider=sociallogin.account.provider
    ).first()
    if mine and mine.uid != sociallogin.account.uid:
        raise refuse("one_for_each_way")


def confirmed_email(sociallogin: SocialLogin) -> str | None:
    """The main address if the provider confirmed it, else another one that it confirmed."""
    confirmed = sorted(
        (address for address in sociallogin.email_addresses if address.verified),
        key=lambda address: not address.primary,
    )
    # Python and Postgres can disagree about small letters outside ASCII.
    return next((a.email.lower() for a in confirmed if a.email.isascii()), None)


def email_taken(person: Person) -> str:
    """Names the way that works. The provider confirmed the address, so this tells no stranger."""
    ways = SocialAccount.objects.filter(user=person).values_list("provider", flat=True)
    return "_".join(["email_taken", *sorted(set(ways))])


@receiver(pre_save, sender=SocialAccount)
def keep_only_a_label(instance: SocialAccount, **_: object) -> None:
    """GitHub sends the whole public profile. We keep one word that the person knows again."""
    sent = instance.extra_data
    label = sent.get("label") or sent.get("login") or sent.get("email") or ""
    instance.extra_data = {"label": label}
