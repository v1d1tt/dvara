# 0002. One LangGraph thread runs each interview

- Status: accepted, tested on 2026-12-25
- Date: 2026-12-25

## Context

An interview stops at each question and waits, often for minutes. The server can restart in that time. A person can send an answer twice, close the page or open two pages.

## Decision

Each interview is one LangGraph thread, saved in Postgres. The thread ID is the interview ID. The graph has these steps:

```mermaid
flowchart LR
    ask[ask: wait for the answer] --> judge[judge: find the points]
    judge --> decide{fixed rule}
    decide -->|follow-up or next question| write[write the question]
    write --> ask
    decide -->|outline or time is used up| score[score each skill]
    score --> report[save the report]
```

- **Rows are the truth.** Questions, turns and results are normal Django rows. The graph state holds only what it needs to go on: position, counters and the last depth.
- **One answer per turn.** The client sends the number of the turn that it answers. A unique row `(interview, number)` is the claim. The second request gets 409 with the current state.
- **The answer is saved first,** before any model call.
- **The work runs in its own task.** The response only reads its events. A client that leaves stops the reader, not the work.
- **A page that comes back** asks `GET /api/interviews/{id}` and shows the saved state.

## What we measured

- Without the claim, two answers at the same moment both passed in 10 of 10 tries. With the claim: one 200 and one 409, 10 of 10.
- After a restart of the server, the interview went on at the right question.
- A save after the end of a stream was lost when the client left. A save in its own task was not lost.
- 20 streams at the same time with pools of 5 connections: 2.1 s, no error.

## Rules for the code

1. No model call before `interrupt()` in the same step. That step runs again from its first line.
2. Each step can run twice. It writes rows with 'update or create' by interview and turn.
3. Checks that can fail with 404 or 409 happen before the stream starts. An error inside a stream gives an empty 200.
4. A claim older than 330 s can be taken over. The host stops each call after 300 s.
5. Make the LangGraph pool by hand with `autocommit=True`, `row_factory=dict_row` and `prepare_threshold=None`. The helper `from_conn_string` prepares each statement, and that breaks behind a pooler.
6. Django has no start event under ASGI. Open the pool on first use.
7. A task that lives longer than its request uses `thread_sensitive=False` for database calls and closes its connections.
8. When the report is saved, delete the thread with `adelete_thread`. The saved steps hold a second copy of the answers.

## Options considered

- A loop in memory: lost after each restart.
- An own state table without LangGraph: possible, but then we write the stop, resume and parallel steps ourselves.
- LangGraph with the Postgres saver (picked, wish of the owner).
