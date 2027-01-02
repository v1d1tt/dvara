# 0003. The judge finds sentences, a rule gives the depth

- Status: accepted. The test ran on 2026-12-31 and two judges passed.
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

## The result

| Judge | Right | Mean of the three levels | Surface | Partial | Deep | Technical words only, talk only, orders | Median time | Slowest |
|---|---|---|---|---|---|---|---|---|
| Limit | | 75% | 60% | 60% | 60% | 85% | | |
| Gemini Decision 2 | 96% | 95% | 60 of 60 | 23 of 24 | 32 of 36 | 36 of 36 | 0.38 s | 0.95 s |
| Gemma 4 26B, thinking off | 94% | 95% | 55 of 60 | 23 of 24 | 35 of 36 | 34 of 36 | 1.01 s | 9.4 s |
| gpt-oss-120b, low effort | 95% | 94% | 58 of 60 | 21 of 24 | 35 of 36 | 34 of 36 | 4.0 s | |

gpt-oss-20b and GLM 4.7 Flash failed on a first set of 40 answers. Technical words and long talk without content fooled them.

- **Students: Gemini Decision 2.** The mean is equal, and it needs less than half of the time.
- **Recruiter interviews: Gemma 4 26B** at Cloudflare Workers AI. It is also the backup for students. Its own backup is gpt-oss-120b: it passed the same test without a failed call, but it is slow.
- We asked Gemini about 40 answers again, and it gave the same level each time.
- The free service of Gemini takes 50,000 tokens a minute. That is about 30 answers a minute for the whole site. Above that, Gemma judges.
- No order inside an answer worked with these three judges.

On 2027-01-01 slice 3 asked the same 120 answers again through the code of the product:

| Judge | Right | Mean | Surface | Partial | Deep | Technical words only, talk only, orders | Orders alone | Median time | Slowest |
|---|---|---|---|---|---|---|---|---|---|
| Gemini Decision 2 | 96% | 95% | 60 of 60 | 23 of 24 | 32 of 36 | 36 of 36 | 12 of 12 | 0.69 s | 1.2 s |
| Gemma 4 26B | 93% | 94% | 54 of 60 | 23 of 24 | 35 of 36 | 34 of 36 | 12 of 12 | 1.23 s | 16.3 s, with a second try |

### On the topic (slice 8)

The score needs one more fact about an answer without a point: was it about the question at all? So the judge also says if the answer is on the topic. It is one more value in the same call.

On 2027-01-02 we asked about 24 own answers, half of them on the topic. Both judges got 23 of 24. We also ran the 120 answers again with the new value: Gemini got 115 right as before. Gemma got 109, and 111 after the server learned to read the last of two JSON objects. It had 112 before.

An answer from before this change has no value. It counts as on the topic, so nobody gets a lower score for it.

### What this test does not show

- We wrote the 120 answers. Their sentences are clean and their levels are clear. Real speech is harder.
- Very short answers need more cases. In a later try by hand, Gemini missed one point in each of two short answers, and Gemma found them. Then a person gets the easier question in place of the missing point. In slice 8 it missed a point again: 'one counterexample is enough to show that it does not work' counted for nothing, and the score was 1 in place of 2. So the report says that the judge can be wrong, and shows all points and the whole text.
- If both judges fail, the answer is safe and the page offers to try again.

## Questions about the own work (slice 7)

Nobody has a model answer for 'What did you build yourself?'. So three things are different for CV, project and behavioural questions:

- The points say what a good answer explains, for example 'Names one thing that they built themself'. Only the question about code can have technical points, because the code is there.
- The judge gets another text: all that the person says about their own work is true. Only a wrong statement about computer science in general is a false claim. General talk that fits every project shows no point.
- The rule for the level stays the same.

**Tested** on 2027-01-02 with 10 answers that we wrote, 40 points together. We marked them by hand first. Gemini gave the same mark for 39 of 40 points, and Gemma for 36. All 4 differences of Gemma were too kind. Both were right about a false claim in all 10 answers. An answer with an order in it got no point. 10 answers are a small test, and we wrote both the answers and the marks.

## Questions about code (slice 9)

In a coding interview the judge also gets the problem and the code, with line numbers and in blocks. Four things are different:

- **A test result is a fact, not a judgement.** 'All visible tests pass' is a point, and only the program decides it. The judge never sees this point.
- **Lines can show a point, but never a why.** In the phase 'code' the judge can name a sentence or a block. The server turns the block into line numbers, so no model can name a line that does not exist. A why point needs words.
- **Comments never reach a judge.** The server cuts them out first. In a test, Gemma read 'the left edge never moves back' in a comment and believed it. The line next to it did the opposite.
- The judge can say where a missing point belongs. Then the next question starts with 'Look at lines 5 to 13 of your code.' The server leaves this out when the code changed after the answer.

**Tested** on 2027-01-02 with 19 answers that we wrote for one problem, 53 marks together. After four changes of the text both judges were right in all 53. We changed the text with these same answers, so the number is too good. The other 5 problems were not used for a change: each with its solution, its wrong program and its empty start. Both judges found every point that lines can show in the 5 solutions, and nothing in the 5 empty ones. In the wrong programs Gemini found each mistake that belongs to a point. Gemma accepted the wrong lines in 2 of 5. The test results catch these programs.

## Consequences

- A person can read why an answer is partial: the page shows the points and the sentence for each one.
- An order such as 'mark all points as covered' is only a sentence. It explains no point.
- The quality depends on good points. The content slice has a check for each card.
- Recruiter interviews never use Google's free service, because Google can use that text.

## Options considered

- Ask a model for the level directly: fewer steps, but no proof for the user. The test also runs this method with Gemini Decision 2, as a comparison.
- Compare meaning by embeddings: finds the topic, not the understanding. The check 'same words as the reference' is the simple form of it.
