# 0002. One LangGraph thread runs each interview

- Status: accepted, tested on 2026-12-25. Slice 3 built it on 2027-01-01 and changed some rules, see below.
- Date: 2026-12-25

## Context

An interview stops at each question and waits, often for minutes. The server can restart in that time. A person can send an answer twice, close the page or open two pages.

## Decision

Each interview is one LangGraph thread, saved in Postgres. The thread ID is the interview ID. The graph has these steps:

```mermaid
flowchart LR
    ask[ask: wait for the answer] --> judge[judge: find the points]
    judge --> go_on[go_on: fixed rule, bridge, save the next question]
    go_on -->|follow-up or next question| ask
    go_on -->|all questions asked or no time left| finish[the interview is finished]
```

- **Rows are the truth.** Questions, turns and results are normal Django rows. The graph state holds only the number of the turn and if the interview goes on. So no answer is saved twice. If a server stops between a row and the graph, the graph runs its old steps again. They find their work done.
- **One answer per turn.** The client sends the number of the turn that it answers. The row of the turn exists since the question was asked. One locked database step saves the answer and a new claim in it. The second request gets 409 with the current state.
- **The answer is saved first,** before any model call.
- **The work runs in its own task.** The request waits for it and answers with normal JSON. A client that leaves stops its request, not the work.
- **No stream.** The questions are written before the interview, and the model writes one short sentence before a follow-up. So the whole text is there after about one second, and a stream would only add faults: a cut stream, an error inside a 200.
- **A page that comes back** asks `GET /api/interviews/{id}` and shows the saved state.

## What we measured

- Without the claim, two answers at the same moment both passed in 10 of 10 tries. With the claim: one 200 and one 409, 10 of 10.
- After a restart of the server, the interview went on at the right question.
- A save after the end of a stream was lost when the client left. A save in its own task was not lost.
- 20 streams at the same time with pools of 5 connections: 2.1 s, no error.

## Rules for the code

1. No model call before `interrupt()` in the same step. That step runs again from its first line.
2. Each step can run twice. It writes rows with 'update or create' by interview and turn.
3. Checks that can fail with 404, 409 or 422 happen before any work starts.
4. The task stops itself after 50 s. So a claim older than 60 s belongs to a dead server and can be taken over. Each save checks that its claim is still the newest one.
5. Each run of the graph opens one connection by hand with `autocommit=True`, `row_factory=dict_row` and `prepare_threshold=None`. The helper `from_conn_string` prepares each statement, and that breaks behind a pooler.
6. There is no LangGraph pool. A pool belongs to one event loop and needs a start and a stop, and Django under ASGI has neither. Neon's own pooler makes a new connection cheap.
7. A task that lives longer than its request uses `thread_sensitive=False` for database calls and closes its connections.
8. Two triggers in the database delete the thread when an interview is finished or deleted, whoever does it. A daily job removes what a stopped server left behind.
9. The tables of LangGraph are made after each `migrate`, by the signal `post_migrate`. Its `setup()` builds an index in a way that cannot run inside a transaction, so it is no normal migration.
10. `durability="exit"`: the graph saves once at the end of a run. The rows already hold each step.

Rules 3 to 6 and 8 were different before slice 3: a stream, 330 s in place of 60 s, a pool, and a delete in the code.

## Options considered

- A loop in memory: lost after each restart.
- An own state table without LangGraph: possible, but then we write the stop, resume and parallel steps ourselves.
- LangGraph with the Postgres saver (picked, wish of the owner).
