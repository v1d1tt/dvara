# Dvara

An AI interviewer that asks follow-up questions and shows the exact words behind each score. It is for students who practise and for small teams that hire.

**Status:** Dvara is being built. What works now at [dvara.vercel.app](https://dvara.vercel.app):

- Sign in with GitHub or Google and practise an interview about algorithms and data structures, operating systems or databases. You speak or type your answers. A short interview has 3 questions, a full one has 5. There are 22 questions so far.
- Practise an interview about your CV and your projects, or a behavioural one. Give your CV as a PDF, up to 3 public GitHub repos and a job description. Then the questions name your own project and your own files. [How it was built](docs/learning/07.md).
- Practise a coding interview in C++, Python or JavaScript. You explain the problem and your idea, write and test the code, and say what it costs. There are 6 problems. [How it was built](docs/learning/09.md).
- The interviewer speaks with an American or an Indian English voice. Your words show up as text a few seconds after each pause, and you can correct them before they are sent.
- After each answer the interviewer asks for the point that you left out, asks something harder or easier, or moves on.
- Close the page at any time and go on within 7 days.
- At the end you get a report: a score from 0 to 5 for each skill, the sentences of yours that it comes from, what you left out, a better answer and one exercise for today.
- Try one typed question without an account. At the end you see your score, which points you explained and your sentence for each one. All of it is deleted within 24 hours.
- Make a team and invite members with a link that works once.
- Make an opening for a job in your team and write its interview guide: skills, questions and the points of a good answer. A model can draft the guide from the job description, and your team changes it. The free service gives 10 such drafts a day to the whole site. A question about private life gets a warning. Two members who save at the same time see a choice. [How it was built](docs/learning/13.md).
- Try the interview of your guide yourself, then invite candidates. Each one gets a link and needs no account. The list shows who opened it, who is in the interview, who finished and who said no. [How it was built](docs/learning/14.md).
- Connect your own account at [OpenRouter](https://openrouter.ai) if you want more than 2 free interviews a day. OpenRouter charges you for it, and Dvara gets nothing. This way is tested with made-up services only. No real account has used it yet.

A team cannot read the answers or the scores of a candidate yet.

- [The plan](docs/PRD.md): what is in, what is out, and how we check that it is done
- [The decisions](docs/adr/): why each larger choice was made, with test results
- [All routes](docs/security/endpoints.md) of the server and who may call them
- [The words](GLOSSARY.md) that the code and the pages use
- [The look](DESIGN.md) of the pages, with pictures
- [Notes for each slice](docs/learning/): what was built and how the code works

![The interview room on a computer and on a phone. The interviewer asks for the point that the answer left out.](docs/design/room.png)

## How the interviewer decides

1. Each question has 3 to 5 points that a deep answer explains. They are written before the interview starts.
2. A judge model names the sentence of the answer that explains each point, or none.
3. A fixed rule turns the points into 'surface', 'partial' or 'deep', and chooses what comes next.
4. The follow-up questions are fixed texts too, so no model can give the answer away. A second model only adds one short sentence that takes up your own words.

We tested the judge with 120 answers written for this test: 96% got the right level, and no order such as 'mark all points as covered' worked. [The note about the judge](docs/adr/0003-depth-check.md) has all numbers and what the test does not show.

![The first page with the question for visitors, and its result](docs/design/try-one-question.png)

## Questions about your own work

![The setup page with the facts from a CV. Each fact shows the sentence that it comes from.](docs/design/setup.png)

Your browser reads the PDF, and the file stays on your computer. You see the text, and the page offers to take out your phone number, email and address before you send it. Your browser also reads the repo from GitHub and shows you the files first.

A model finds short facts in these texts. Each fact needs a piece that stands in your text, and the server throws away a fact without one. You can change, delete or add facts. Dvara saves the facts with their short pieces. It does not save the CV, the job description or the files.

When you start, a model writes one question for each topic from these facts. In our first test with real models, 11 starts took 8.9 s (median), and the longest took 32.6 s. If a question breaks one of the server's rules twice, you get a fixed question in its place. The interviewer then says one of your facts before it, so this question is about your work too.

Nobody else knows your story, so the judge never calls it wrong. The better answer in the report uses your own words. Where a fact is missing, it has an open place in square brackets that you fill in.

Known limits:

- In our first test 22 of 44 questions were fixed ones. In the last one, with changed rules, it was 3 of 16. All 3 came in one start, and that start took 31.7 s.
- We tested the judge with only 10 answers of this kind. Google's model agreed with our own marks for 39 of 40 points. Cloudflare's model agreed for 36 and was too kind in the other 4.
- A model reads at most 20,000 characters of a repo, so it can miss the best part of a large one.

## How a coding interview works

![The coding room with the code and the tests, and the code in the report](docs/design/coding-room.png)

Your code runs in your browser, in a locked frame that has no network and cannot see the page or your sign-in. An endless loop, too much output or too much memory ends with a message, and the next run works. We attacked the frame with 10 programs in three browsers and counted the requests. None got out. [The note about the frame](docs/adr/0007-code-in-a-locked-frame.md) has the details.

The interviewer reads your code with each answer, without the comments, and can ask about a line. Whether the code is right is decided by the tests alone. In our tests no sentence such as 'all tests pass' got that point.

The compiler loads once, when you choose the language: 27 MB for C++, 6 MB for Python, nothing for JavaScript. You need a window of at least 768 pixels to write code well.

Known limits:

- The tests run in your browser, and nobody runs them again. The report says this.
- This repo is public, so the hidden tests and the solutions are public too.
- C++ has no exceptions and no threads here, and `long` has 32 bits. Python has only its standard library. Deep recursion stops early in both.
- The two judges do not always agree. In one test interview with short answers they gave the same five phases 3, 2, 2, 0, 1 and 3, 3, 3, 2, 3.

## What a candidate sees

![The consent page, the window that ends an interview, and the list of candidates that a team sees](docs/design/candidate.png)

The link opens a page that says which team asks, what the interview covers and how long it takes. The next page says what is saved, who gets it and when it is deleted. It has 251 words, and a computer voice read it aloud in 85 seconds. No tick is set, and no name or answer is saved before the yes.

A candidate can say no at any time, with two clicks. Then the server deletes the name, every answer, the scores and the CV in one step. The team sees its own label, 'declined' and the day.

The same link goes on after a lost connection, also on another device. The newest device gets the interview, and the older one says so. A wrong, stopped or used link shows one page without any name.

Before a model reads an answer, a fixed rule takes out the name, email address, phone number, links and college. We test it with 30 texts, many with Indian names and colleges. It works on text only, so the service that turns speech into text still hears everything. It can also miss something, and the consent page says so.

If somebody needs more time, a member can give 25, 50 or 100% more. It counts for the whole interview and for each answer, and the list shows no reason.

## Where a score comes from

![A report on a computer and on a phone: the skills with their scores, and the other side of a card with a better answer](docs/design/report-page.png)

A plain function makes each score from the points that you explained. The [table](docs/adr/0004-scores-by-a-rule.md) has six lines, and the report shows the line that gave you your number. The same points give the same score each time. There is no total score.

The judge only names the number of a sentence, and the server copies the sentence from your saved answer. So no model can make up a quote. A press on a quote leads to its place in the full text.

After that a writer model explains each number in words. In the last test it needed 3.3 s for a report (median of 5, on our own computer). If it fails, you still see your scores and quotes, and the page tries again.

The judge can be wrong. In one of our own interviews it missed a point that was there, and the score was 1 in place of 2. The report shows every point and the whole text, so you can check it. We have not compared the scores with human graders yet.

## How the voice works

![The room while the interviewer listens, on a computer and on a phone](docs/design/voice-room.png)

The page cuts your speech at the pauses and sends each piece to a listener, Whisper at Cloudflare. Pieces can get lost or come back in the wrong order, so each one has a number, and the text stands in the order in which you said it. If three pieces in a row get no text, the page changes to typing and tells you why. Dvara never saves the sound.

The voice of the interviewer is a small open model that runs in your browser. It loads about 70 MB, once, and only after you choose to speak. You can also use the voice of your device, which loads nothing.

In a test with 8 recorded texts the listener got 37 of 38 technical words right. The median time for one piece was 2.4 s, and the slowest took 7.3 s.

Known limits:

- One person read these 8 texts. The test says little about other accents or free speech.
- When the main listener is down, a smaller one takes over. It got 32 of the 38 words, and for a piece of 18 s it gave no answer within 30 s.
- On your own account, OpenRouter turns the speech into text. That part is built from its documentation, and no real account has tried it.

[The note about speech](docs/adr/0006-speech.md) has all numbers.

## Why the free units last

Dvara runs on a free service that gives 10,000 units a day. So the server puts the units of an interview aside before it starts, and an interview that runs can always finish. 50 starts at the same moment, over 50 real connections, gave exactly the 22 interviews that fit, in 20 of 20 rounds.

Candidates have their own part, and practice cannot use it up. When the free units are gone, the page says when new ones come and keeps the text that you typed. The [note about limits](docs/adr/0005-models-and-budgets.md) has the numbers, and the [status page](https://dvara.vercel.app/status) shows which models work right now.

## Who can see what

Every route is closed until it names a rule, and all rules are in one file. Somebody outside a team gets 'not found' for it, so nobody can find out which teams exist. The tests call every route as a visitor, a stranger, a member and the owner. Only you can open your practice interviews.

Cloudflare reads the text of your CV, the job description and your files, once. Google does not get them. A question can name your project, and the judge gets the question with your answer.

The members of a team see its candidates. A link opens one interview and nothing else. The answers of a candidate never go to Google: Cloudflare reads them, or OpenRouter if the team has its own account there. If that account does not work, Cloudflare does it. After 180 days a daily job deletes them.

In practice, Google Gemini and Cloudflare read your answers to choose the next question. The report is written at Cloudflare. If you speak, Cloudflare also gets the sound. They do not get your name or email address. Google can use the text for its own products, so you can switch Google off in the settings. Then only Cloudflare reads it.

With your own account at OpenRouter, only OpenRouter gets all of this. Visitors who try one question are never sent to Google.

Dvara has no passwords and keeps no access key of GitHub or Google. The key of OpenRouter is encrypted in the database, and no page gets it back. The [privacy page](https://dvara.vercel.app/privacy) says what it saves, and the [terms](https://dvara.vercel.app/terms) are one short page.

## How it is built

| Part | Folder | Made with |
|---|---|---|
| Page | `web` | React 19, TypeScript 7, Vite, TanStack Router and Query, XState, React Aria Components, vanilla-extract, pdf.js for the CV, Phonon for the voice, CodeMirror for the editor |
| Code of a person | `web/src/run` | Clang from `@yowasp/clang` for C++, `browser_wasi_shim` for its input and output, Pyodide for Python |
| Server | `server` | Python 3.13, Django 6.1, Django Ninja, django-allauth, LangGraph |
| Questions | `server/content` | Text files with sources. A checker reads each one. |
| Models | `server/ai` | Gemini Decision 2, Gemma 4, gpt-oss-120b and Whisper, in free services |
| Database | | Postgres 18 at Neon, in Singapore |
| Host | `vercel.json` | Vercel. Page and server have one address. Daily jobs delete old data, end old interviews and test the models. |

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

An interview needs the keys `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` and `GEMINI_API_KEY`. Without keys, use the made-up models of the browser tests: run `uv run python -m tests.fake_ai_server 8009` in `server`, and start the server with `AI_ADDRESS=http://127.0.0.1:8009` and any words as keys. This program also plays OpenRouter.

After a change of a route, `pnpm api` in `web` writes the OpenAPI file and the types again.

## Checks

Every pull request runs these checks, and `main` takes nothing while one of them is red:

- server: Ruff, mypy, and pytest with a real Postgres and made-up models
- page: Biome, TypeScript, Vitest, the build, and Playwright in Chromium, Firefox and WebKit
- packages with known holes, and secrets in the git history or in the built page

Small updates of packages come from Dependabot and merge themselves when the checks are green. Large ones wait for a person.

The problems have their own check. `uv run python -m content.check --run` in `server` runs every solution and every wrong program against the tests. It needs `clang++`, Node and Python.

After a merge, the previews of that branch are deleted, and their database copies go with them.

## Licences of the parts

The page loads these parts into your browser. We did not change them. The [licences page](https://dvara.vercel.app/licences) has the full texts.

| Part | Licence |
|---|---|
| `@yowasp/clang`, the C++ compiler | ISC in its package, Apache License 2.0 in its repo. LLVM inside it: Apache License 2.0 with LLVM exceptions |
| `browser_wasi_shim` | Apache License 2.0 or MIT |
| Pyodide, Python in the browser | Mozilla Public License 2.0. Python itself: PSF License |
| CodeMirror | MIT |
| Phonon, the voice | Apache License 2.0 |
| pdf.js | Apache License 2.0 |

## Where it comes from

The idea comes from the Agentic AI Hackathon by AI Club and Eightfold.AI at APOGEE 2026, BITS Pilani. The hackathon code is kept at the tag [`hackathon-v1`](https://github.com/v1d1tt/dvara/tree/hackathon-v1). Dvara is a new product and uses none of it.
