# 0005. Free models with reserved budgets, and the own account

- Status: accepted. The judges are chosen. The model that writes the questions is chosen in slice 3.
- Date: 2026-12-25

## Context

The site is public and costs nothing to run. Free AI services have daily limits, and free models disappear. While we planned, one speech model was removed from the service although its price was still in the list.

## Decision

The server has five AI jobs: interviewer, judge, writer, listener and voice. The voice runs in the browser ([0006](0006-speech.md)). For the other four, a small table names a main model and a backup.

| Who | Text | Speech to text |
|---|---|---|
| Student, free | Cloudflare Workers AI. The judge is Gemini Decision 2, and its backup is Gemma 4 26B at Workers AI ([0003](0003-depth-check.md)). | Cloudflare Workers AI |
| Candidate, free | Cloudflare Workers AI only. The judge is Gemma 4 26B. | Cloudflare Workers AI |
| Own OpenRouter account | a fixed list of models that we tested, with data collection denied | the same account |

- **Direct HTTP calls** with `httpx`. Each job has one function. There is no AI library in between.
- **Answers as JSON** are checked with Pydantic. A wrong form gets one retry, then the backup.
- **Thinking is off** for every text model, and each call has a time limit. With thinking on, Gemma needed 18 s to judge one answer and 9 s to write one question.
- **Reservation.** Before an interview starts, the server puts its units aside in one database step. A running interview cannot stop because of a budget. The unused part goes back at the end.
- **Units for candidates.** A part of each day belongs to candidates only. If it is used up, the invite gets one more day and the page says so.
- **Daily check.** A job asks each model one test question. A model that fails is replaced by its backup. The health page shows this.
- **Own account.** The person signs in at OpenRouter (OAuth with PKCE). The server gets a key that belongs to this person, encrypts it and never sends it back. A team can do the same through its owner.

## Numbers

The free service gives 10,000 units a day ([prices](https://developers.cloudflare.com/workers-ai/platform/pricing/)). One interview by voice needs about 1,300 to 1,600 units. This is our estimate from the price list. The server saves the real use of each interview.

## The model that writes the questions

Measured on 2026-12-31: the median time of three calls until the first sentence was complete. The page can speak as soon as this sentence is there. All four models wrote good questions in this small test.

| Model at Workers AI | First sentence |
|---|---|
| GLM 4.7 Flash, thinking off | 0.5 s |
| gpt-oss-20b, low effort | 0.9 s |
| Gemma 4 26B, thinking off | 1.2 s |
| gpt-oss-120b, low effort | 2.4 s |

Slice 3 chooses between GLM and Gemma with more questions, and the other one is the backup. In the depth test one call to GLM took 22 s, and one to Gemma 9 s. So the time limit matters more than the median.

## Options considered

- Only the user's own key: no limits for us, but nobody tries a site that asks for a key first.
- Groq: its public table shows 100 requests a day for the larger models. One interview needs 30 or more.
- Gemini Flash free: 20 requests a day.
- Workers AI (picked): one budget that we control, no training on the data and no storage.

## Consequences

- About 5 full interviews by voice fit into one day for the whole site. That is enough for a student project, not for a company. The page says this openly.
- Typed interviews cost about half.
