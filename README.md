# Dvara

An AI interviewer that asks follow-up questions and shows the exact words behind each score. It is for students who practise and for small teams that hire.

**Status:** Dvara is being built, and you cannot start an interview yet. At [dvara.vercel.app](https://dvara.vercel.app) the first page shows which version of the server runs and whether the database answers. The pages for accounts and teams are there too: sign in with GitHub, make a team, and invite members with a link that works once. Sign-in with Google is built but not connected yet.

- [The plan](docs/PRD.md): what is in, what is out, and how we check that it is done
- [The decisions](docs/adr/): why each larger choice was made, with test results
- [All routes](docs/security/endpoints.md) of the server and who may call them
- [The words](GLOSSARY.md) that the code and the pages use
- [The look](DESIGN.md) of the pages, with pictures
- [Notes for each slice](docs/learning/): what was built and how the code works

![The team page of an owner and the page that an invited person sees, with made-up names](docs/design/teams.png)

## Who can see what

Every route is closed until it names a rule, and all rules are in one file. Somebody outside a team gets 'not found' for it, so nobody can find out which teams exist. The tests call every route as a visitor, a stranger, a member and the owner.

Dvara has no passwords and keeps no access key of GitHub or Google. The [privacy page](https://dvara.vercel.app/privacy) says what it saves, and the [terms](https://dvara.vercel.app/terms) are one short page.

## How it is built

| Part | Folder | Made with |
|---|---|---|
| Page | `web` | React 19, TypeScript 7, Vite, TanStack Router and Query, React Aria Components, vanilla-extract |
| Server | `server` | Python 3.13, Django 6.1, Django Ninja, django-allauth |
| Database | | Postgres 18 at Neon, in Singapore |
| Host | `vercel.json` | Vercel. Page and server have one address. A daily job deletes old sessions and invites. |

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

On your computer the sign-in page has a small test form that signs you in as any email. It needs no keys, and it does not exist on the live site. To try the real sign-in, make an app at GitHub or Google and set `SIGNIN_GITHUB_ID` and `SIGNIN_GITHUB_SECRET`, or the same two names with `GOOGLE`. The way back is `http://localhost:5173/accounts/github/login/callback/`, or the same with `google`.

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
