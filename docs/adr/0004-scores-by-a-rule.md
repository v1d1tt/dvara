# 0004. A fixed rule makes each score

- Status: accepted
- Date: 2026-12-25

## Context

Two of the four failures in the brief are about scores: the same answer gets different scores, and nobody can see why. Most tools ask a model for the number and then for a reason. The reason then explains a number that the model could also have given differently.

## Decision

The judge finds which sentence shows which point ([0003](0003-depth-check.md)). A plain function makes the number from that. The writer model only explains it in words.

| Score | Rule for one question | Level |
|---|---|---|
| 0 | No answer, another topic, or only a false claim | surface |
| 1 | On the topic, but no point is explained | surface |
| 2 | Less than half of the points | partial |
| 3 | Half of the points or more | partial |
| 4 | Three quarters or more, with a why point | deep |
| 5 | All points, and the answer to a harder follow-up was at least partial | deep |

- Points from follow-ups count for their main question.
- A false claim that stays lowers the score by 1.
- The score of a skill is the mean of its questions, rounded to the nearest whole number. The report shows the calculation.
- **No evidence, no score.** A skill that nobody asked about gets 'not asked'. A skipped question counts as 0, and the report says 'skipped'.
- There is no total score. There is no advice to hire or not.

Human raters use the same table, so that people and AI can be compared.

## What never counts

Accent, grammar, simple words, speed, pauses, tone, face, flags, and personal facts such as health, family, religion or age. In a candidate's interview the server also removes name, email, phone number, links and college before a model reads the text. Tests compare answers with and without these things. The score must be the same.

## Options considered

- The model gives the number: usual, but the number moves between runs and the reason comes after it.
- The mean of several model runs: more stable, costs three times more, still no reason that can be checked.
- A rule on top of points (picked).

## Consequences

- The same points always give the same score. A change can only come from the judge, and the page shows where.
- The rule is short enough to print on the report page.
- The rule can be wrong for some skills. The comparison with human graders ([0011](0011-comparison-with-human-graders.md)) tests it against a model that gives the number directly. The result is public. If the direct model agrees clearly better with the humans, we decide again.
