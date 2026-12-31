# 0001. Django and the page run together on Vercel

- Status: accepted by the owner, tested on 2026-12-25
- Date: 2026-12-25

## Context

The product needs a Python server that streams text, works for some seconds after the user leaves, and costs nothing. The owner compared 14 hosts and chose Vercel. The question was if Django can do this there.

## Decision

One Vercel project named `dvara` in the Singapore region (`sin1`) with two services: `web` (Vite) and `server` (Django, started as `config.asgi:application`). The framework preset of the project is `services`. The database is Postgres at Neon, also in Singapore.

## What we measured

A small Django app with LangGraph and Django Ninja ran on the real host.

| Question | Result |
|---|---|
| Does text stream through the rewrite? | Yes. 10 events between 0.67 and 5.20 s, one each half second. |
| Does work go on after the client leaves? | Yes. A task of 6 s did all 12 steps. |
| How long is the first call after a quiet time? | 3.0 s after 125 minutes, 2.8 and 2.7 s after 15 minutes. The next call takes 0.2 s. |
| How large is the server? | 53 MB on the host. The limit is 500 MB. |
| Which body size passes? | 4,400,000 bytes pass. 4.4 x 1024 x 1024 bytes give 413. |
| Does the host compress large files? | Yes. A WebAssembly file of 74.5 MB arrives as 20.9 MB (Brotli). First time 14 s, from the cache of the host 1.6 s. |

Two requests in one day got no answer for 50 to 60 s. All repeats were normal, and the log of the host shows no error. The test computer was on a network that looks like a mobile one. We do not know the cause.

## Options considered

- Render or Railway: a normal server that stays awake, but the free plan sleeps or ends.
- Cloudflare Workers: better free limits, but Django does not fit there.
- Vercel (picked): one place for page and server, tested.

## Consequences

- The server keeps nothing in memory between calls. All state is in Postgres.
- The page calls `/api/health` when it opens, so the server is awake before the user needs it.
- The page has its own time limit and a retry for each call. Each write is safe to send twice.
- `/api/health` does not touch the database. The free database plan has 100 compute hours a month. That is about 400 hours at the smallest size, and a month has 720. A monitor that asks the database each minute would use them up.
- The database comes from the Neon integration of Vercel. It writes `DATABASE_URL` (pooled) and `DATABASE_URL_UNPOOLED` (direct) into the project, so nobody copies a secret. The app uses the pooled address. Migrations use the direct one. Two pools with at most 5 connections each: Django and LangGraph.
- The daily jobs use Vercel Schedules. The older `crons` setting is marked as legacy.
- The free plan is for non-commercial use.
- Only `vercel.json` belongs to the host. The app is plain Django and static files, so it can move.

## The database, tested in slice 1

On 2026-12-31 a build on Vercel called the database through the pooler of Neon. Each call held its connection for 0.4 s.

| 20 calls at the same time from | Errors | Most connections of the app |
|---|---|---|
| 1 copy of the server | 0 | 3 |
| 4 copies | 0 | 8 |
| 20 copies | 0 | 14 |

The limit of the database is 112. The numbers also hold connections that the pooler had kept open from the row above. The direct address works too, and migrations use it. The build ran in Washington, not in the function in Singapore.
