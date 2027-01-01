"""The live site must not start with a missing secret."""

import os
import subprocess
import sys
from pathlib import Path

import pytest

SECRETS = {"SECRET_KEY": "a", "CRON_SECRET": "b"}


def start_live(
    code: str = "import config.settings as s; print(s.VERSION, s.DEBUG)", **extra: str
) -> subprocess.CompletedProcess[str]:
    names = {"PATH": os.environ["PATH"], "VERCEL": "1", **extra}
    return subprocess.run(
        [sys.executable, "-c", code],
        cwd=Path(__file__).parents[1],
        env=names,
        capture_output=True,
        text=True,
    )


@pytest.mark.parametrize("missing", SECRETS)
def test_a_missing_secret_stops_the_live_site(missing: str) -> None:
    given = {name: value for name, value in SECRETS.items() if name != missing}
    result = start_live(**given)
    assert result.returncode != 0
    assert f"KeyError: '{missing}'" in result.stderr


def test_the_version_is_the_short_commit() -> None:
    result = start_live(**SECRETS, VERCEL_GIT_COMMIT_SHA="37cb70a1234567890")
    assert result.stdout.split() == ["37cb70a", "False"]


HOSTS = (
    "import config.asgi; from django.test import Client\n"
    "for host in ('dvara.vercel.app', 'dvara-1.vercel.app', 'dvara-git-x.vercel.app',"
    " 'evil.vercel.app', 'evil.example'):\n"
    "    print(Client().get('/api/health', headers={'host': host}).status_code)"
)
ADDRESSES = {"VERCEL_URL": "dvara-1.vercel.app", "VERCEL_BRANCH_URL": "dvara-git-x.vercel.app"}


def test_the_live_site_answers_only_to_its_own_addresses() -> None:
    result = start_live(HOSTS, **SECRETS, **ADDRESSES, VERCEL_ENV="production")
    # The daily job of the host calls the second address.
    assert result.stdout.split() == ["200", "200", "400", "400", "400"]


def test_a_preview_answers_only_to_its_own_addresses() -> None:
    result = start_live(HOSTS, **SECRETS, **ADDRESSES, VERCEL_ENV="preview")
    assert result.stdout.split() == ["400", "200", "200", "400", "400"]


@pytest.mark.parametrize("where", ["production", "preview", "development", ""])
def test_the_test_sign_in_does_not_exist_on_the_host(where: str) -> None:
    result = start_live(
        "import config.asgi; from config.api import api; from tests.test_routes import *\n"
        "print('POST /api/test-sign-in' in routes_of_the_api(api))\n"
        "print('/api/test-sign-in' in set(paths_of_django(get_resolver().url_patterns)))\n"
        "print('/api/me' in set(paths_of_django(get_resolver().url_patterns)))\n"
        "call = Client().post('/api/test-sign-in', {'email': 'a@example.com'},"
        " 'application/json', headers={'host': 'dvara-1.vercel.app'})\n"
        "print(call.status_code)",
        **SECRETS,
        **ADDRESSES,
        VERCEL_ENV=where,
    )
    assert result.stdout.split() == ["False", "False", "True", "404"], result.stderr


def test_the_cookies_of_the_live_site() -> None:
    """Asks the live settings for a real session cookie and for the cookie of the CSRF header."""
    result = start_live(
        "import config.asgi\n"
        "from django.contrib.sessions.middleware import SessionMiddleware\n"
        "from django.http import HttpResponse\n"
        "from django.test import RequestFactory, Client\n"
        "class Saved(dict):\n"
        "    modified = accessed = True; session_key = 'k'\n"
        "    is_empty = lambda self: False; save = lambda self: None\n"
        "    get_expire_at_browser_close = lambda self: False\n"
        "    get_expiry_age = lambda self: 1209600\n"
        "request = RequestFactory().get('/'); request.session = Saved()\n"
        "empty = SessionMiddleware(lambda r: HttpResponse())\n"
        "print(empty.process_response(request, HttpResponse()).cookies)\n"
        "call = Client().get('/api/sign-in', headers={'host': 'dvara-1.vercel.app'}, secure=True)\n"
        "print(call.cookies)",
        **SECRETS,
        **ADDRESSES,
        DATABASE_URL="postgresql://localhost/nothing",
    )
    session, csrf = result.stdout.splitlines()
    assert session.startswith("Set-Cookie: __Host-sessionid=k;"), result.stderr
    for part in ("HttpOnly", "Secure", "SameSite=Lax", "Path=/", "Max-Age=1209600"):
        assert f"; {part}" in session
    assert "Domain" not in session
    assert csrf.startswith("Set-Cookie: __Host-csrftoken=")
    for part in ("Secure", "SameSite=Lax", "Path=/"):
        assert f"; {part}" in csrf
    assert "Domain" not in csrf


def test_the_live_site_starts_without_the_sign_in_keys() -> None:
    code = (
        "import config.settings as s\n"
        "print(*[len(way['APPS']) for way in s.SOCIALACCOUNT_PROVIDERS.values()])"
    )
    assert start_live(code, **SECRETS).stdout.split() == ["0", "0"]
    github = {"SIGNIN_GITHUB_ID": "a", "SIGNIN_GITHUB_SECRET": "b"}
    assert start_live(code, **SECRETS, **github).stdout.split() == ["1", "0"]
    half = {"SIGNIN_GOOGLE_ID": "a"}
    assert start_live(code, **SECRETS, **half).stdout.split() == ["0", "0"]


@pytest.mark.parametrize("where", ["production", "preview", "development", ""])
def test_the_host_has_no_made_up_ai_server_and_no_larger_pots(where: str) -> None:
    code = "import config.settings as s; print(repr(s.AI_ADDRESS), s.POTS_TIMES)"
    more = {"AI_ADDRESS": "http://127.0.0.1:1", "POTS_TIMES": "100"}
    result = start_live(code, **SECRETS, VERCEL_ENV=where, **more)
    assert result.stdout.strip() == "'' 1"
