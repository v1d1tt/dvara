import json
import re
import sys
from collections import Counter
from pathlib import Path
from typing import TypeAliasType

from ninja import Schema

from config.api import api

FILE = Path(__file__).parents[1] / "openapi.json"


def test_the_saved_openapi_file_is_up_to_date() -> None:
    # The page makes its types from this file. To write it again: `pnpm api` in /web.
    assert json.loads(FILE.read_text()) == json.loads(json.dumps(api.get_openapi_schema()))


def test_no_two_schemas_have_the_same_name() -> None:
    """The file knows a schema by its name. The second one would take the place of the first."""
    found = {
        (one.__name__, one.__module__)
        for module in list(sys.modules.values())
        if re.fullmatch(r"\w+\.\w*api", module.__name__)
        for one in vars(module).values()
        if isinstance(one, TypeAliasType) or (isinstance(one, type) and issubclass(one, Schema))
    }
    assert ("CandidateOut", "hiring.invite_api") in found
    names = Counter(name for name, _ in found)
    assert [name for name, count in names.items() if count > 1] == []
