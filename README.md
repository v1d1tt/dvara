# Dvara

An AI interviewer that asks follow-up questions and shows the exact words behind each score. It is for students who practise and for small teams that hire.

**Status:** Dvara is being built, and you cannot start an interview yet. The first page is live at [dvara.vercel.app](https://dvara.vercel.app). It shows which version of the server runs and whether the database answers.

- [The plan](docs/PRD.md): what is in, what is out, and how we check that it is done
- [The decisions](docs/adr/): why each larger choice was made, with test results
- [All routes](docs/security/endpoints.md) of the server and who may call them
- [The words](GLOSSARY.md) that the code and the pages use
- [The look](DESIGN.md) of the pages, with pictures
- [Notes for each slice](docs/learning/): what was built and how the code works

## How it is built

| Part | Folder | Made with |
|---|---|---|
| Page | `web` | React 19, TypeScript 7, Vite, TanStack Router and Query, React Aria Components, vanilla-extract |
| Server | `server` | Python 3.13, Django 6.1, Django Ninja |
| Database | | Postgres 18 at Neon, in Singapore |
| Host | `vercel.json` | Vercel. Page and server have one address. A daily job deletes old sessions. |

The server writes an OpenAPI file, and the page gets its types from it. A wrong field name between the two fails a check.

## Run it on your computer

You need [uv](https://docs.astral.sh/uv/), Node 26, [pnpm](https://pnpm.io/) 12 and a Postgres database.

```bash
cd server
export DATABASE_URL=postgresql://localhost/dvara
uv sync
uv run python manage.py migrate
uv run uvicorn config.asgi:application --reload
```

In a second window:

```bash
cd web
pnpm install
pnpm dev
```

After a change of a route, `pnpm api` in `web` writes the OpenAPI file and the types again.

## Checks

Every pull request runs these checks, and `main` takes nothing while one of them is red:

- server: Ruff, mypy, and pytest with a real Postgres
- page: Biome, TypeScript, Vitest, the build, and Playwright in Chromium, Firefox and WebKit
- packages with known holes, and secrets in the git history or in the built page

Small updates of packages come from Dependabot and merge themselves when the checks are green. Large ones wait for a person.

After a merge, the previews of that branch are deleted, and their database copies go with them.

## Where it comes from

The idea comes from the Agentic AI Hackathon by AI Club and Eightfold.AI at APOGEE 2026, BITS Pilani. The hackathon code is kept at the tag [`hackathon-v1`](https://github.com/v1d1tt/dvara/tree/hackathon-v1). Dvara is a new product and uses none of it.
