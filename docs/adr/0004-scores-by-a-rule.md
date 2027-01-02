# 0004. A fixed rule makes each score

- Status: accepted. Slice 8 built it on 2027-01-02 and wrote down the open cases, see below.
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
- A false claim that stays lowers the score by 1. It stays unless a later answer to the same main question shows a point and has no false claim.
- The score of a skill is the mean of its questions, rounded to the nearest whole number. A half goes up: 2 and 3 give 3. The report shows the calculation.
- **No evidence, no score.** A skill that nobody asked about gets 'not asked'. A skipped question counts as 0, and the report says 'skipped'.
- There is no total score. There is no advice to hire or not.

### Cases that the table does not name

| Case | Result | Why |
|---|---|---|
| The question was open when the interview ended | no score, 'not answered' | Nobody said no to it. |
| No judge read the answer | no score, 'not judged' | A 0 would be a guess. |
| One of two questions has no score | the mean of the other one | The page names the one that is missing. |
| A hint | the score does not change, and the report names it | The table has no line for it. |
| Points of the harder question | only count for 5 | They are other points than those of the main question. |
| A false claim with a score of 0 | stays 0 | |
| A phase of a coding interview | 5 needs all points, and no harder question | A phase has no harder question. |
| A point that the tests decide | counts like the other points | So code that fails a test can reach 4, but never 5. |

## Who writes what in a report

| Part | Comes from |
|---|---|
| Score, level, calculation | the rule |
| Names of the points | the card |
| Quotes | a copy of the saved answer, with its place |
| Reason, better answer, next step | the writer |

The writer gets the reference, the two lists of points and what was said. It never gets the number: it gets a sentence for it. The server checks its words. A text with a score, a link or a missing part is refused. Its reason must not say the opposite of the number. So when no point was found, a sentence such as 'You explained ...' is taken out, and when every point was shown, a sentence such as 'You did not mention ...'.

**For the own work** (slice 7) the writer has no reference with facts. It shows only the form of a better answer, with the words of the person. Where a fact is missing, it writes an open place, for example '[say here how much faster it was]'. The server takes out each sentence with a number or a name that nobody said. If a point is missing and there is no open place, the server adds one. The same table gives the score.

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
