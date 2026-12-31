import json
from pathlib import Path

from config.api import api

FILE = Path(__file__).parents[1] / "openapi.json"


def test_the_saved_openapi_file_is_up_to_date() -> None:
    # The page makes its types from this file. To write it again: `pnpm api` in /web.
    assert json.loads(FILE.read_text()) == json.loads(json.dumps(api.get_openapi_schema()))
