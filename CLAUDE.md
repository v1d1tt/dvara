# Dvara

An AI interviewer for students who practise and small teams that hire. This repo is project 7 of the portfolio upgrade. Load the `project-upgrade` skill for any work here.

The plan is `docs/PRD.md`. It is the final scope: a feature is in the plan or it is out. Do not write about later versions.

## Project rules

- **Git:** commit only under the owner's git identity. No co-author line and no mention of an AI tool in commit messages, PR titles or PR text.
- **Branch and PR per slice:** each slice has its own branch `slice/NN-short-name`, cut from `origin/main`. After its tests pass: one commit, push, one PR with `Closes #NN`. Never push in the middle of a slice. Never push to `main`.
- **Names:** issue #NN is slice NN. The PR title is `Slice NN: <ticket title>`. PR numbers do not match, because GitHub counts issues and PRs together.
- **Merging:** the owner gave the merge rights on 2026-12-25. The agent merges a PR when every check is green. From slice 1 on, use auto-merge: `gh pr merge <n> --auto --merge --delete-branch`.
- **Public repo:** ask the owner before the repo becomes public.
- **Domain:** ask the owner before anything uses the owner's own domain. The site stays at `dvara.vercel.app`.
- **README:** update it in the same commit as the slice. It never promises something that is not live.
- **Docs first:** look up each library and platform in Context7 before you write code for it.
- **Learning notes:** each slice adds `docs/learning/NN.md`: what was built, how the code flows, why each library, versions, 2 or 3 interview questions with answers.
- **Words:** add a new domain word to `GLOSSARY.md` before you use it in code.
- **Routes:** a new route needs its row in `docs/security/endpoints.md` in the same commit.
- **Secrets:** never in the repo, never in a log, never in a message. Local keys are in `.local/`, which git does not see.
- **Language:** simple words and short sentences in documents and on the pages.

## Two builders at the same time

Slices 1 to 3 come one after the other. Slices 4, 5 and 6 can be built at the same time. After 4 and 5, one builder owns the student side and one owns the recruiter side. The main session merges.

| Area | Student builder | Recruiter builder |
|---|---|---|
| Slices | 7 to 12 | 13 to 18 |
| Server apps | `practice`, `reports` | `hiring` |
| Page folders | `web/src/student` | `web/src/hiring` |
| Shared: `interviews`, `ai`, `limits`, `accounts`, `teams`, `content`, `web/src/room`, `web/src/ui` | only with a note in the PR | only with a note in the PR |

- Each builder uses its own git worktree, database name and test port (`E2E_PORT`).
- Before a PR: rebase on `origin/main`, make the API types again, run all checks.
- Two migrations with the same number: the second PR makes its migration again after the rebase.

## Agent skills

### Issue tracker

The plan is `docs/PRD.md`. The tickets are GitHub issues #1 to #21 on `v1d1tt/dvara` (use the `gh` CLI). Each one has a 'Blocked by' line and a list of criteria.

### Design

The look is in `DESIGN.md`, with pictures in `docs/design/`. The owner chose it on 2026-12-31. Read it before you build a page. Use the `impeccable` skill for pages.

### Domain docs

One context: `GLOSSARY.md` and `docs/adr/`.
