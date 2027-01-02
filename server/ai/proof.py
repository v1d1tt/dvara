"""Looks if a model added a name or a number that its source does not have."""

import re


def _plain(text: str) -> str:
    return re.sub(r"[\s_]+", "", text).casefold()


def _numbers(text: str) -> set[str]:
    return set(re.findall(r"\d+(?:\.\d+)?", re.sub(r"(?<=\d),(?=\d)", "", text)))


def stands_in(text: str, source: str) -> bool:
    """Each number and each name in the text also stands in the source. So a model cannot add '40%'
    or 'Redis' to a fact."""
    if not _numbers(text) <= _numbers(source):
        return False
    plain = _plain(source)
    words = re.findall(r"[^\s,;:()\"]+", text)
    for index, word in enumerate(words):
        name = word.strip(".'!?")
        starts = index == 0 or words[index - 1].endswith((".", "!", "?"))
        is_name = (name[:1].isupper() and not starts) or any(one.isupper() for one in name[1:])
        # 'I', "I'm" and "I've" are no names.
        if is_name and not re.fullmatch(r"I(?:'\w+)?", name) and _plain(name) not in plain:
            return False
    return True
