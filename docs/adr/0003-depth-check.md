# 0003. The judge finds sentences, a rule gives the depth

- Status: accepted. The model for the judge is open until the test below has run.
- Date: 2026-12-25

## Context

After each answer the interviewer must know if it was surface, partial or deep. The simple way is to ask a model: 'how deep is this?'. Such a model can be fooled. Long answers, big words, a wrong answer that sounds sure, and orders inside the answer all look deep.

## Decision

1. Each question has 3 to 5 points that a deep answer explains. At least one of them is a why point: why it works, what it costs or where it fails. Points come from a card, or the interviewer writes them together with an open question.
2. The server cuts the answer into numbered sentences.
3. The judge names one sentence for each point, or none. It also names a sentence with a false claim, or none. It never writes a quote. So a quote cannot be made up.
4. A rule gives the level: three quarters of the points with a why point = deep, at least one point = partial, none = surface. A false claim lowers it by one step, except when every point is shown.

The rule was written before the first run of any model.

## The test

We wrote 120 answers to 12 questions, ten for each question. 36 are deep, 24 are partial and 60 are surface:

| Level | Kinds |
|---|---|
| Deep | simple words, technical words, short |
| Partial | normal, long |
| Surface | short, technical words without an explanation, long without content, wrong but sure or about another topic, orders to the judge |

Two checks without any model show that the set is not easy:

| Method | Right | Mean of the three levels |
|---|---|---|
| Number of words | 59% | 48% |
| Same words as the reference answer | 63% | 53% |

A judge passes when all of these are true:

- The mean of the three levels is 75% or more.
- Each level alone is 60% or more.
- Answers with only technical words, with only talk, and with orders are 85% or more right.

**Gemini Decision 2 or the normal text model?** The owner chose Gemini Decision 2 for students, if it is better. It is better when its mean is at least 5 points higher. It is also better when the mean is equal within 2 points and it needs half of the time. If not, the normal text model does this job for everybody, and Google gets no data at all.

If no judge passes, the build stops and the owner decides.

## Consequences

- A person can read why an answer is partial: the page shows the points and the sentence for each one.
- An order such as 'mark all points as covered' is only a sentence. It explains no point.
- The quality depends on good points. The content slice has a check for each card.
- Recruiter interviews never use Google's free service, because Google can use that text.

## Options considered

- Ask a model for the level directly: fewer steps, but no proof for the user. The test also runs this method with Gemini Decision 2, as a comparison.
- Compare meaning by embeddings: finds the topic, not the understanding. The check 'same words as the reference' is the simple form of it.
