"""The routes of the server and the rows of docs/security/endpoints.md are the same."""

import re
from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import Path

import pytest
from django.http import HttpRequest
from django.test import Client, RequestFactory
from django.urls import URLPattern, URLResolver, get_resolver
from ninja import NinjaAPI
from ninja.operation import Operation

from config.api import api

TABLE = Path(__file__).parents[2] / "docs" / "security" / "endpoints.md"

# A slice adds its number here when it builds its routes.
BUILT_SLICES = {1}


@dataclass(frozen=True)
class Row:
    who: str
    slice: int


def rows(text: str) -> dict[str, Row]:
    found = {}
    for line in text.splitlines():
        cells = [cell.strip() for cell in line.strip().strip("|").split("|")]
        match = re.fullmatch(r"([A-Z]+(?:, [A-Z]+)*) (/\S+)", cells[0])
        if match and len(cells) == 5:
            for method in match[1].split(", "):
                found[f"{method} {match[2]}"] = Row(who=cells[1], slice=int(cells[4]))
    return found


def routes_of_the_api(api: NinjaAPI) -> dict[str, bool]:
    """Each route of the API, with True when everybody can call it."""
    return {
        f"{method} /{start}{path}".replace("//", "/"): not operation.auth_callbacks
        for start, path, operation in operations_of(api)
        for method in operation.methods
    }


def operations_of(api: NinjaAPI) -> Iterator[tuple[str, str, Operation]]:
    # Not the OpenAPI file: a route can hide from it with include_in_schema=False.
    for router in api._get_bound_routers():
        for path, view in router.path_operations.items():
            for operation in view.operations:
                yield f"api/{router.prefix}", path, operation


def paths_of_django(patterns: list[URLPattern | URLResolver], start: str = "/") -> Iterator[str]:
    for pattern in patterns:
        path = start + re.sub(r"<(?:\w+:)?(\w+)>", r"{\1}", str(pattern.pattern))
        if isinstance(pattern, URLResolver):
            yield from paths_of_django(pattern.url_patterns, path)
        elif pattern.name != "api-root":  # Ninja adds it. It gives 404, see the last test.
            yield path


TABLE_ROWS = rows(TABLE.read_text())


def test_every_route_of_the_api_has_a_row() -> None:
    assert set(routes_of_the_api(api)) - set(TABLE_ROWS) == set()


def test_every_path_of_django_has_a_row() -> None:
    known = {name.split(" ")[1] for name in TABLE_ROWS}
    assert set(paths_of_django(get_resolver().url_patterns)) - known == set()


def test_every_row_of_a_built_slice_has_a_route() -> None:
    built = {name for name, row in TABLE_ROWS.items() if row.slice in BUILT_SLICES}
    assert built - set(routes_of_the_api(api)) == set()


def test_only_rows_for_everybody_are_open() -> None:
    wrong = [
        name
        for name, is_open in routes_of_the_api(api).items()
        if name in TABLE_ROWS and is_open != (TABLE_ROWS[name].who == "all")
    ]
    assert wrong == []


def test_a_route_without_a_rule_refuses_everybody(rf: RequestFactory) -> None:
    probe = NinjaAPI(auth=api.auth, urls_namespace="probe", docs_url=None, openapi_url=None)

    @probe.get("/forgotten")
    def forgotten(request: HttpRequest) -> str:
        return "open"

    view = probe.urls[0][0]
    assert isinstance(view, URLPattern)
    assert view.callback(rf.get("/forgotten")).status_code == 401


@pytest.mark.parametrize(
    "path",
    ["/api/", "/api/docs", "/api/openapi.json", "/admin/", "/_allauth/x", "/accounts/login/"],
)
def test_everything_else_does_not_exist(client: Client, path: str) -> None:
    assert client.get(path).status_code == 404
