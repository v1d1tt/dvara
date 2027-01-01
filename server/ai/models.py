"""Which model does which job (ADR 0003 and ADR 0005). Nothing else in the code names a model."""

from typing import Literal

type Mode = Literal["practice", "drill", "retry", "candidate", "test_run", "trial"]

GEMINI = "gemini-decision-2"
GEMMA = "@cf/google/gemma-4-26b-a4b-it"
GPT_OSS = "@cf/openai/gpt-oss-120b"

# Google can use what its free service gets. So only the own practice of a person goes there.
# A mode that is not in this list never reaches Google.
MODES_WITH_GOOGLE: frozenset[Mode] = frozenset({"practice", "drill", "retry"})

INTERVIEWER = GEMMA


def judges(mode: Mode, google_service: bool) -> tuple[str, str]:
    """The judge and its backup. `google_service` is the switch of the person."""
    if mode in MODES_WITH_GOOGLE and google_service:
        return GEMINI, GEMMA
    return GEMMA, GPT_OSS
