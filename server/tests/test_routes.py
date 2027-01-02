"""The routes of the server and the rows of docs/security/endpoints.md are the same."""

import re
from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import Path

import pytest
from allauth import urls as provider_urls
from allauth.account import urls as account_urls
from allauth.headless import urls as headless_urls
from allauth.headless.constants import Client as PackageClient
from allauth.socialaccount import urls as social_urls
from django.http import HttpRequest
from django.test import Client, RequestFactory
from django.urls import URLPattern, URLResolver, get_resolver
from ninja import NinjaAPI
from ninja.operation import Operation

from config.access import closed
from config.api import api

TABLE = Path(__file__).parents[2] / "docs" / "security" / "endpoints.md"

# A slice adds its number here when it builds its routes.
BUILT_SLICES = {1, 2, 3, 4, 5, 7, 8, 13, 14}

# django-allauth answers these. All others of its paths stay closed.
PACKAGE_PATHS = {
    "/_allauth/browser/v1/auth/provider/redirect",
    "/accounts/github/login/callback/",
    "/accounts/google/login/callback/",
}


@dataclass(frozen=True)
class Row:
    who: str
    limit: str
    slice: int


def rows(text: str) -> dict[str, Row]:
    found = {}
    for line in text.splitlines():
        cells = [cell.strip() for cell in line.strip().strip("|").split("|")]
        match = re.fullmatch(r"([A-Z]+(?:, [A-Z]+)*) (/\S+)", cells[0])
        if match and len(cells) == 5:
            for method in match[1].split(", "):
                found[f"{method} {match[2]}"] = Row(
                    who=cells[1], limit=cells[3], slice=int(cells[4])
                )
    return found


def routes_of_the_api(api: NinjaAPI) -> dict[str, str]:
    """Each route of the API with the word for who can call it."""
    return {
        f"{method} {without_types(f'/{start}{path}')}": who_can_call(operation)
        for start, path, operation in operations_of(api)
        for method in operation.methods
    }


def without_types(path: str) -> str:
    """`/teams/{uuid:team}` is `/teams/{team}` in the table."""
    return re.sub(r"[{<](?:\w+:)?(\w+)[}>]", r"{\1}", path.replace("//", "/"))


def who_can_call(operation: Operation) -> str:
    rules = [getattr(rule, "who", "nobody") for rule in operation.auth_callbacks]
    return " + ".join(rules) or "all"


def operations_of(api: NinjaAPI) -> Iterator[tuple[str, str, Operation]]:
    # Not the OpenAPI file: a route can hide from it with include_in_schema=False.
    for router in api._get_bound_routers():
        for path, view in router.path_operations.items():
            for operation in view.operations:
                yield f"api/{router.prefix}", path, operation


def paths_of_django(patterns: list[URLPattern | URLResolver], start: str = "/") -> Iterator[str]:
    for pattern in patterns:
        path = without_types(start + str(pattern.pattern))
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
    package = {name for name in built if name.split(" ")[1] in PACKAGE_PATHS}
    assert len(package) == len(PACKAGE_PATHS)
    assert built - package - set(routes_of_the_api(api)) == set()


def test_only_three_paths_of_the_sign_in_package_are_open() -> None:
    paths = set(paths_of_django(get_resolver().url_patterns))
    assert {path for path in paths if not path.startswith("/api/")} == PACKAGE_PATHS


@pytest.mark.django_db
def test_every_other_path_of_the_package_is_closed(client: Client) -> None:
    """Read from the package, so a new version of it cannot open one without a red test."""
    offered = set(paths_of_django(provider_urls.build_provider_urlpatterns(), "/accounts/"))
    offered |= set(paths_of_django(account_urls.urlpatterns, "/accounts/"))
    offered |= set(paths_of_django(social_urls.urlpatterns, "/accounts/3rdparty/"))
    for kind in PackageClient:
        patterns = headless_urls.build_urlpatterns(kind)
        offered |= set(paths_of_django(patterns, f"/_allauth/{kind.value}/"))
    assert offered >= PACKAGE_PATHS
    assert len(offered) > 25
    for path in offered - PACKAGE_PATHS:
        for call in (client.get, client.post):
            assert call(re.sub(r"{\w+}", "x", path)).status_code == 404, path


def test_each_route_has_the_rule_of_its_row() -> None:
    routes = routes_of_the_api(api)
    assert routes == {name: TABLE_ROWS[name].who for name in routes}


def test_each_route_has_the_limit_of_its_row() -> None:
    limits = {
        f"{method} {without_types(f'/{start}{path}')}": getattr(rule, "limit", "")
        for start, path, operation in operations_of(api)
        for method in operation.methods
        for rule in operation.auth_callbacks or [closed]
    }
    assert len(limits) >= 40
    for name, limit in limits.items():
        said = re.split(r"[, .]", TABLE_ROWS[name].limit)[0]
        without = TABLE_ROWS[name].who == "job" or said in ("none", "-")
        assert limit == ("" if without else said), name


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
