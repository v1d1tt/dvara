"""What a score from 0 to 5 means for one question (ADR 0004), in words for its number of points.

The server is the one place for these words. A test compares them with the rule for the depth in
`interviews/rules.py`, so the two cannot say different things.
"""

from math import ceil


def table(points: int) -> list[str]:
    """The words for the scores 0 to 5, in this order."""
    half, most = ceil(points / 2), ceil(points * 3 / 4)
    part = str(half - 1) if half <= 2 else f"1 to {half - 1}"
    more = f"{most} of {points} points or more" if most < points else f"All {points} points"
    return [
        "No answer, another topic, or only a wrong claim.",
        "On the topic, but no point is explained.",
        f"{part} of {points} points.",
        f"{half} of {points} points or more, but not enough for a 4.",
        f"{more}, with a why point among them.",
        f"All {points} points, and the answer to the harder question was at least partly right.",
    ]
