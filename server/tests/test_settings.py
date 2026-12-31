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


def test_the_live_site_answers_only_to_its_own_address() -> None:
    result = start_live(
        "import config.asgi; from django.test import Client\n"
        "for host in ('dvara.vercel.app', 'evil.example'):\n"
        "    print(Client().get('/api/health', headers={'host': host}).status_code)",
        **SECRETS,
    )
    assert result.stdout.split() == ["200", "400"]
