"""Which model does which job (ADR 0003 and ADR 0005). Nothing else in the code names a model."""

from typing import Literal

type Mode = Literal["practice", "drill", "retry", "candidate", "test_run", "trial"]

GEMINI = "gemini-decision-2"
GEMMA = "@cf/google/gemma-4-26b-a4b-it"
GPT_OSS = "@cf/openai/gpt-oss-120b"
LISTENER = "@cf/openai/whisper-large-v3-turbo"
# It is smaller and takes no hint (ADR 0006).
LISTENER_BACKUP = "@cf/openai/whisper"

# Google can use what its free service gets. So only the own practice of a person goes there.
# A mode that is not in this list never reaches Google.
MODES_WITH_GOOGLE: frozenset[Mode] = frozenset({"practice", "drill", "retry"})

INTERVIEWER = GEMMA

# The same two models at OpenRouter, for somebody with an own account.
OWN_GEMMA = "google/gemma-4-26b-a4b-it"
OWN_GPT_OSS = "openai/gpt-oss-120b"
OWN_INTERVIEWER = OWN_GEMMA

OWN_LISTENER = "openai/whisper-large-v3-turbo"


def drafters(own_account: bool) -> tuple[str, str]:
    """The model that drafts a guide, and its backup: those of team interviews, never Google."""
    return (OWN_GEMMA, OWN_GPT_OSS) if own_account else (GEMMA, GPT_OSS)


def judges(mode: Mode, google_service: bool, own_account: bool = False) -> tuple[str, str]:
    """The judge and its backup. `google_service` is the switch of the person."""
    if own_account:
        return OWN_GEMMA, OWN_GPT_OSS
    if mode in MODES_WITH_GOOGLE and google_service:
        return GEMINI, GEMMA
    return GEMMA, GPT_OSS


def writers(own_account: bool = False) -> tuple[str, str]:
    """The writer and its backup, for every mode. None of them runs at Google: the model there
    makes decisions and writes no text. So the switch of the person has nothing to turn off."""
    return (OWN_GEMMA, OWN_GPT_OSS) if own_account else (GEMMA, GPT_OSS)
