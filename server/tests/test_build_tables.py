"""A preview changes tables only when its database is surely not the live one."""

import pytest
from django.db import connection

import build_tables

pytestmark = pytest.mark.django_db

LIVE = "postgresql://u:p@ep-live-1.neon.example/db"
LIVE_POOLED = "postgresql://u:p@ep-live-1-pooler.neon.example/db?sslmode=require"
COPY = "postgresql://u:p@ep-copy-2.neon.example/db"


@pytest.fixture
def commands(monkeypatch: pytest.MonkeyPatch) -> list[str]:
    called: list[str] = []
    monkeypatch.setattr(build_tables, "call_command", lambda name, **_: called.append(name))
    return called


def test_the_live_build_changes_the_tables_and_a_copy_may_too(commands: list[str]) -> None:
    for _ in range(2):  # Each live build writes the row again.
        build_tables.change_tables("production", LIVE)
    build_tables.change_tables("preview", COPY)
    assert commands == ["migrate"] * 3


@pytest.mark.parametrize("address", [LIVE, LIVE_POOLED, "postgresql:///db"])
def test_a_preview_with_the_live_database_changes_nothing(
    commands: list[str], address: str
) -> None:
    build_tables.change_tables("production", LIVE_POOLED)
    commands.clear()
    build_tables.change_tables("preview", address)
    assert commands == []


def test_without_the_row_of_the_live_build_there_is_no_proof(commands: list[str]) -> None:
    build_tables.change_tables("preview", COPY)
    with connection.cursor() as cursor:
        cursor.execute("CREATE TABLE live_database (host text NOT NULL)")
    build_tables.change_tables("preview", COPY)
    assert commands == []


@pytest.mark.parametrize("where", ["", "development", "Preview"])
def test_an_unknown_place_changes_nothing(commands: list[str], where: str) -> None:
    build_tables.change_tables("production", LIVE)
    commands.clear()
    build_tables.change_tables(where, COPY)
    assert commands == []


def test_the_build_log_names_no_address(
    commands: list[str], capsys: pytest.CaptureFixture[str]
) -> None:
    for where in ("production", "preview"):
        print(build_tables.change_tables(where, LIVE))
    assert "neon" not in capsys.readouterr().out
