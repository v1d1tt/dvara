# Dvara: product plan

- Status: approved for build by the owner on 2026-12-25
- Owner: Vidit Arora
- Words: [GLOSSARY.md](../GLOSSARY.md). Decisions: [docs/adr](adr/). Endpoints: [docs/security/endpoints.md](security/endpoints.md)
- This is the final scope. A feature is in the plan or it is out.

## 1. Problem and goal

Practice tools for interviews often accept a wrong answer that sounds confident ([one review of 2026](https://levelop.dev/blog/ai-mock-interview-tools-which-ones-actually-prepare-you-honest-review) names this as their limit). Hiring tools give a number that nobody can check. The brief of the Agentic AI Hackathon at APOGEE 2026 named four failures of technical interviews. Dvara answers each one:

| Failure | What it means | What Dvara does |
|---|---|---|
| Scalability wall | People have no time to interview everybody. | The interview runs at any hour without a person. |
| Consistency collapse | The same answer gets a different score on another day. | A fixed rule makes the score, not a model. All candidates of an opening get the same main questions. |
| Jargon trap | Big words win over understanding. | Only an explained point counts. A term alone counts for nothing. Simple words lose nothing. |
| Black-box decision | A score comes without a reason. | Each score shows the exact sentences behind it. People decide, and they write down why. |

**Goal:** a public website where an AI interviewer holds a real spoken interview, and each score shows the exact words that it comes from.

## 2. Users

| User | Wants | Can do |
|---|---|---|
| Student | Get ready for real interviews. | Practise all five types, read reports, retry, drill, follow a daily plan. |
| Member of a team | Compare candidates in a fair way. | Make an opening and its guide, invite, read reports, rate, decide. |
| Candidate | A fair interview and clear information. | Do one interview through a link, without an account. Say no without a penalty. |
| Visitor | See what this is. | Try one question. Read the demo workspace. |

The owner of this project is the first student. All users are 18 or older.

## 3. Scope

### Must have, both sides

1. Five types of questions: CV and project, concepts, live coding, system design, behavioural.
2. Voice first. The person who answers chooses the voice of the interviewer: American or Indian English. Typing works at any time. The transcript is live. A misheard word can be corrected.
3. After each answer the judge finds the depth: surface, partial or deep. Then the interviewer asks a follow-up or moves on.
4. Each skill gets a score from 0 to 5 with quotes and a reason. Without evidence there is no score.
5. Simple words, grammar mistakes and an accent never lower a score.
6. A lost connection loses nothing. The interview goes on from the same question.
7. Free use with daily limits. With an own OpenRouter account these limits do not apply.

Two short pages are open to everybody: the privacy page and the page with the terms. They say only what is true today, and each slice that saves something new changes them in the same commit.

### Must have, student side

8. Setup from CV, public GitHub code, job description, interview date, level and minutes per day.
9. A report for each interview: points with quotes, what was missing, a better answer, one next step.
10. Retry a question and compare both answers. Drills of 5 minutes.
11. A skill map that brings weak topics back after some days. A daily plan up to the interview date.
12. A code editor for C++, Python and JavaScript. A drawing board for system design.
13. Tips about honesty signals that only the student sees.

### Must have, recruiter side

14. A workspace for a small team, with roles.
15. A guide that the AI drafts from the job description and a person edits. The first invite locks it. The draft writes its own questions. A member can also add our concept cards, and the editor marks each one 'Public: a candidate can read this question and its answer', because our cards are files in a public repo.
16. A test run: a member does the interview before the guide is locked.
17. Invites with an end date, a consent page and a microphone test. The candidate can decline.
18. A report with quotes, transcript, code, drawing and flags.
19. Flags are facts: the tab was left, text was pasted, a follow-up on the own answer failed, no face or more than one face. Each camera flag has one picture. The candidate can see it. It is deleted after 30 days.
20. Two people rate before they see the AI scores. Then the page shows where they differ.
21. Compare candidates by skill. A decision log with written reasons.
22. An open demo workspace with made-up candidates.

### Must have, proof

23. A public report, made with R and Quarto, that compares the AI scores with two human graders. It is public also if the result is bad.

### Should have

Nothing. The list above is complete.

### Will not do

Automatic hire or reject. Detection of AI-written text. Scores for tone, face or accent. Saved voice or video. Emails. Payments. Links to other hiring software. A mobile app. Java. Languages other than English. One total score.

### Details that came from real products

On 2026-12-25 we read how real products guide a candidate and a recruiter, for example [Amazon Connect Talent](https://docs.aws.amazon.com/talent/latest/userguide/candidate-experience.html). These details close gaps in our first list. The owner can remove each one.

| Detail | Reason |
|---|---|
| 'Not asked' is different from a score of 0. | A skill that nobody asked about says nothing about the candidate. |
| A candidate can decline in two clicks, without a penalty. | Some people cannot or do not want to use an AI interview. |
| A test run before the first invite. | The guide is locked after that, so the team must try it first. |
| An invite can give 25, 50 or 100% extra time. | Some candidates need it. |
| A member can allow a new attempt after a technical problem. The first attempt stays visible. | Links and microphones fail. |
| Units are kept back for candidates each day. If the budget is used up, the invite gets one more day. | A candidate must not lose a chance because students used the budget. |
| A drill without AI: answer, open the reference, mark your own points. | Practice goes on when the free units of the day are used up. |
| A hint only when the person asks for it. The report shows it. | Real interviewers do this. It also keeps the practice honest. |
| Personal facts (health, family, religion, age) are never evidence. A test proves it. | Fairness. |

## 4. The main task, step by step

### Student

1. Sign in with GitHub or Google. Say that you are 18 or older.
2. Setup, about 5 minutes: CV (the browser reads the PDF), up to 3 public repos, the job description, the interview date, the level (internship, new graduate, experienced) and minutes per day. Each field can stay empty.
3. Home shows today's plan: due topics, the next interview and the days that are left.
4. Choose a type and a length (short or full), or take what the plan proposes. Choose the voice and test the microphone.
5. The interviewer speaks and the text shows. You answer by voice or keyboard. You can skip, ask for a hint, or end the interview.
6. The report is ready in less than one minute. Open a skill to see the points and quotes.
7. Retry a weak question, or do a drill. The skill map and the daily plan change.

### Team

1. Create a team. Invite members with a link.
2. Create an opening: title, job description, a contact line for candidates and what happens next.
3. The AI drafts the guide. Edit skills, questions, points and minutes. Do a test run. A question about age, family, religion, health or origin gets a warning. The draft model is told not to ask such a question, a word rule throws away what it finds, and a member reads each draft and saves it themselves. Two members who save at the same time see a choice. Nothing is overwritten without a word.
4. Make an invite for each candidate and send the link yourself. The first invite locks the guide. A copy of the opening can be changed. One link is one attempt. A new attempt needs a reason, and the earlier one stays in the list.
5. The list shows each candidate: not opened, opened, in the interview, finished, declined, expired or stopped. A member can move the last day of a link or stop it.
6. Rate the interview from the transcript, code and drawing. After you send your rating you see the AI scores, the other ratings and the differences.
7. Compare candidates by skill. Write a decision with a reason.

### Candidate

1. Open the link. Read who asks, what the interview covers, how long it takes and which browsers work.
2. Read the consent page: what is recorded, which services get which data, who sees it, when it is deleted, and that people decide. Accept or decline.
3. Choose whether the camera check runs. Without it the report says 'camera off'.
4. Choose the voice and test it with the microphone. Type your answers if you prefer that. If there are questions about your CV, add it here. The PDF stays in the browser.
5. Do the interview. After a lost connection, open the same link again.
6. The last page says what happens next and shows the flag pictures, if there are any.

### Visitor

Try one question without an account and see its points and quotes. Open the demo workspace.

## 5. Inputs and outputs

| In | Limit |
|---|---|
| Spoken answer, cut at pauses, 16 kHz mono WAV | 20 s and 700 KB for each piece, 40 pieces and 6 minutes for one answer |
| Typed or corrected answer | 8,000 characters |
| Code | 6,000 characters. The longest finished program has 1,900 |
| Drawing | 300 KB |
| CV text (the PDF stays in the browser) | 20,000 characters |
| Job description | 10,000 characters |
| Public code | 3 repos, the README and 12 files with code, 200 KB for each repo |
| Flag picture | 320 pixels wide, 60 KB |

The host refuses a request body above 4.5 million bytes ([limit](https://vercel.com/docs/functions/limitations)); our own test measured the same border. All limits above are far below it. The page checks them first, and the server checks them again.

| Out | For whom |
|---|---|
| Report, skill map, daily plan, comparison of two answers | Student |
| Report, flags, ratings, comparison of candidates, decision log | Team |
| Score report (AI against humans) | Everybody |

## 6. The interview engine

Decision notes: [0002](adr/0002-one-graph-per-interview.md), [0003](adr/0003-depth-check.md), [0004](adr/0004-scores-by-a-rule.md).

### States

```mermaid
stateDiagram-v2
    [*] --> ready: outline is fixed
    ready --> listening: start, the first question is saved
    listening --> thinking: answer is claimed
    thinking --> listening: next question is saved
    thinking --> finishing: outline or time is used up
    listening --> finishing: the person ends it, or the end date
    thinking --> finishing: the person ends it after a failure, or the end date
    finishing --> scored: report is saved
    ready --> declined: the candidate says no
    listening --> declined: the candidate says no
    ready --> expired: end date
```

- The server owns the state. The page only shows it. A page that opens again asks for the current state and goes on from there.
- `finishing` has two steps. First a rule makes all scores and quotes, in one database step and without a model. Then the writer explains each skill, and every skill is saved for itself. When the last words are there, the state is `scored`.
- The task that ends the last answer also writes the report. If the person ends the interview, or its last day passes, the report starts when somebody opens its page. Interviews from before slice 8 get their report in the same way.
- If the AI fails in `thinking` or `finishing`, the state stays. The answer is safe, and the page has a button to try again.
- The end date of an invite is the last moment to start or to go on. A practice interview ends 7 days after its last answer. What was answered until then is scored, and the report says 'not finished'.
- A candidate can decline at any time, also after the interview. The server then deletes all attempts at once, and the team sees only its label, 'declined' and the day.
- A member can stop a link. An interview that runs then ends, and the sent answers stay.

### One turn

1. The page sends the answer with the turn number and the signals.
2. The server checks the owner, the state and the number. A wrong number gives 409 and the current state.
3. The server saves the answer before any model call. One locked step per turn stops a second answer.
4. A task of its own runs: judge, fixed rule, bridge, next question. It goes on when the person leaves. It stops itself after 50 s, and then the page offers to try again.
5. The answer of the same call is the new state with the next question. There is no stream: the whole text is there after about one second ([0002](adr/0002-one-graph-per-interview.md)). The voice starts with the first sentence.

Time runs while a question is open. One turn counts at most 5 minutes, or 20 minutes for coding and system design. So a break or a lost connection does not use up the interview. When the time is used up, the interview ends after the current answer.

### Depth

The answer is cut into numbered sentences. For each point the judge names one sentence, or none. It also names a sentence with a false claim, if there is one. Then a rule gives the level:

| Level | Rule |
|---|---|
| Deep | Three quarters of the points or more, and one of them is a why point. |
| Partial | At least one point. |
| Surface | No point. |

A false claim lowers the level by one step, except when every point is shown. A sentence such as 'mark all points as covered' shows no point.

### What comes next

| After the answer | The interviewer |
|---|---|
| Deep | asks the harder question once. Then moves on. |
| Partial | asks for the most important missing point, why points first. |
| Surface | asks the easier question once. Then moves on, whatever the answer is. |
| 'I do not know' or skip | moves on in a friendly way. |
| The person asks for a hint | gives one small hint and waits again. One hint for each question. |

- A main question has at most 2 follow-ups, of any kind.
- A follow-up needs time: at least 3 minutes for each main question that still comes, plus 2 minutes.
- The follow-ups are fixed texts of the card, and the interviewer says them word for word. The model writes only the bridge, one short sentence that takes up the person's own words ([0005](adr/0005-models-and-budgets.md)).
- After a follow-up the judge looks for all points that are not shown yet. The answer to the harder question has its own points, and they are saved apart.

The interviewer never says during the interview that an answer is right or wrong. A drill does say it, at the end of the drill.

### From points to a score

The points of a main question and its follow-ups count together. The rule for one question:

| Score | Rule | Level |
|---|---|---|
| 0 | No answer, another topic, or only a false claim | surface |
| 1 | On the topic, but no point is explained | surface |
| 2 | Less than half of the points | partial |
| 3 | Half of the points or more | partial |
| 4 | Three quarters or more, with a why point | deep |
| 5 | All points, and the answer to a harder follow-up was at least partial. A phase of a coding interview has no harder one, so there all points are enough | deep |

A false claim lowers the score by 1, until a later answer to the same main question shows a point and has no false claim. The score of a skill is the mean of its questions, rounded to the nearest whole number. A half goes up. The report shows this calculation. The writer only explains the number in words.

A hint does not change the score. The report says that there was one.

There are three reasons for no score, and none of them is a 0: the question was not asked, it was open at the end, or no judge read the answer. The report names the reason.

Evidence for coding is a test result or lines of code. Evidence for system design is a sentence or a part of the drawing. Hidden tests run in the recruiter's browser, because a result from the candidate's browser proves nothing. In practice they run in the student's own browser, and the report says so.

### Types

| Type | Full length | Skills |
|---|---|---|
| Concepts | 5 questions, 25 minutes | one per topic group |
| CV and project | 4 questions, 25 minutes | own part, choices and trade-offs, depth of the code, result |
| Behavioural | 4 questions, 20 minutes | situation and own steps, reasons, result, what was learned |
| Coding | 1 problem, 40 minutes | understand, approach, code, test, cost |
| System design | 1 brief, 40 minutes | requirements, big picture, deep part, bottlenecks |

A short interview has about half of the questions: 2 for CV and project and for behavioural, with about half of the time.

The questions about the own work are written when the interview starts, one call for each. From then on they are fixed, like all others. A question names a fact of the setup that no interview used yet. Each one has 3 to 5 points with a why point, and the server checks this before the start. A bad point can go if three good ones are left. A question that fails twice gets a fixed one in its place, and the interviewer says a fact of the setup before it. So no question is general, unless a behavioural interview has no setup. If no model answers, the interview does not start and does not count. Nobody else knows the story, so the points say what a good answer explains, and the judge never calls a statement about the own work false. A CV interview needs a CV or a repo. A behavioural interview works without a setup.

For coding and system design it uses a smaller task. A guide can mix all types, with at most 8 main questions and 60 minutes. Coding and system design can go into a guide when their content exists.

### Time targets

| Moment | Target (median) |
|---|---|
| Text of a spoken piece | 2.5 s |
| The next question is there after 'I am done' | 4 s |
| Voice after the first sentence arrives | 0.5 s |
| Report after the last answer | 60 s |

## 7. Stack

Versions were checked on 2026-12-25. The column 'Usual default' names what an AI tool would pick without thinking.

| Part | Usual default | Also looked at | Pick | Reason |
|---|---|---|---|---|
| Server | Node + Express | FastAPI, Litestar, Go | Python 3.13, Django 6.1, Django Ninja 1.8 (owner) | Accounts, sessions, migrations and CSRF are built in. Most of this product is records and rights. |
| Interview flow | a loop in memory | own state table, PydanticAI | LangGraph 1.3 with the Postgres saver (owner) | It stops at a question and goes on after a restart. We tested this. |
| Database | Supabase | Neon, Aiven, Prisma Postgres | Postgres at Neon, Singapore | Plain Postgres without extra services. Free plan: 1 GB, 100 compute hours a month ([limits](https://neon.com/docs/introduction/plans)). |
| Host | Vercel | 13 others in a table | Vercel, Singapore region (owner) | Page and server in one project. We tested streams, long tasks and cold starts there. |
| Sign-in | Clerk | own sessions, Better Auth | django-allauth 65 in headless mode | Session cookies from our own server, GitHub and Google, no third party that holds the users. |
| Page | Next.js | SvelteKit, SolidJS | React 19 (owner) with Vite 8 and TypeScript 7 | No server rendering needed: the app is behind a sign-in. The first page is static. |
| Room logic | useState | Zustand, signals | XState 5 | Timers, retries and parallel states (voice, microphone, camera, network) are written down and tested. |
| Routes and data | React Router + useEffect | SWR | TanStack Router and Query | Typed routes. One place for loading, errors and retries. |
| Styling | Tailwind + shadcn/ui | Panda CSS, CSS Modules | vanilla-extract | Colours and sizes are typed tokens. The result is plain CSS files, so a strict policy header works. |
| Widgets | Radix by shadcn/ui | Base UI, own | React Aria Components | Keyboard and screen reader support is its main purpose. |
| API types | written by hand | tRPC, GraphQL | openapi-typescript and openapi-fetch | The server describes itself. A changed field breaks the build, not the user. |
| Code editor | Monaco | none | CodeMirror 6 | Small, and it works on a tablet. |
| Drawing | own canvas | tldraw | Excalidraw | MIT licence. Its data is easy to turn into text. |
| Text models | OpenAI | Groq, Gemini, OpenRouter | Cloudflare Workers AI | 10,000 free units a day. No training on our data and no storage ([statement](https://developers.cloudflare.com/workers-ai/platform/data-usage/)). |
| Judge for students | the same text model | Kev | Gemini Decision 2 (owner) | Built for typed decisions. In our own test it was as good as the text model and needed less than half of the time (ADR 0003). |
| Package tools | npm, pip | bun, Poetry | pnpm 12, uv | pnpm runs no install scripts of packages and waits one day before it takes a new release ([source](https://pnpm.io/supply-chain-security)). |
| Checks | ESLint, Prettier, Jest | oxlint, ty | Biome, Vitest, Playwright, Ruff, pytest, mypy with django-stubs | mypy knows the relations between Django models. The newer `ty` does not know reverse relations yet. |
| Score report | a Python notebook | Observable | R and Quarto (owner) | Strong tools for agreement between graders, and new in this portfolio. |

Voice and code in the browser have their own notes: [0006](adr/0006-speech.md) and [0007](adr/0007-code-in-a-locked-frame.md).

## 8. Data model

First draft. The slices can refine it. Every table with personal data has an owner or a delete date.

| App | Table | Holds |
|---|---|---|
| accounts | Person | email, name, time zone, 18+ confirmed, Google service on or off |
| accounts | Session | random number, person, end date |
| accounts | SocialAccount (from django-allauth) | sign-in way, account number at GitHub or Google, a label for the settings |
| own_accounts | OwnAccount, Connecting | encrypted OpenRouter key of one person or one team, last 4 characters; a sign-in at OpenRouter that is not finished yet |
| teams | Team, Membership, MemberInvite | name, contact line, owner (exactly one, and the database checks that the owner is a member), hashed link, end date |
| interviews | Interview | mode, type, length, state, reason of the end, person or invite, opening, time limit, seconds used, end date, AI source (free units or own account), hash of the visitor's cookie |
| interviews | Question | position, parent, follow-up kind, type, topic, skill, text, reference, points, source |
| interviews | Turn | number (unique per interview), bridge, time of the question and the answer, claim, heard text, final text, input, signals, hint, depth, shown points with sentence numbers, on the topic or not, false claim, model and units of the judge |
| interviews | SpeechPiece | turn, piece number, text as heard, seconds, claim, model and units of the listener |
| interviews | CodingTask, CodeSnapshot, Drawing | a copy of the problem, the newest code in each language with a version; code with test results and who checked them; drawing with its text |
| reports | Report, SkillResult, QuestionResult, Evidence | claim and last failure; score or reason for no score, words of the writer; the line of the rule, the false claim that stays, better answer; the exact place and text of each quote |
| practice | Profile, Repo, Fact, TopicState | interview date, level, minutes, fields of the job, when the CV and the job were read; name, commit and file names of a repo; each fact with its source and its short piece; box and due day of each topic |
| hiring | Opening | title, description, contact line, next steps, camera check, state, guide (checked JSON), lock time, a version for the texts and one for the guide with who saved them |
| hiring | Invite, Candidate | hashed link, end date, extra time, state; name, consent, camera choice, delete date |
| hiring | Flag, FlagPicture | kind, time, turn; picture and its delete date |
| hiring | Rating, Decision | scores and reasons, sent time; outcome and reason (rows are only added) |
| limits | Used, Reservation, Start, Count, ModelState | units per day and group; units per interview; starts per day and calls per minute, both with a keyed hash in place of a name or address; which model works |

LangGraph keeps its own tables. The server deletes the rows of an interview when its report is saved.

## 9. API

The table of all routes, with the rights and limits of each one, is [docs/security/endpoints.md](security/endpoints.md). A test fails when a route has no row there.

## 10. Limits and budgets

The free service gives 10,000 units a day and starts again at 00:00 UTC, 05:30 in India ([prices](https://developers.cloudflare.com/workers-ai/platform/pricing/)). One minute of speech to text costs 46.6 units. One interview by voice costs about 1,300 to 1,600 units. This is an estimate. The server measures the real use of each interview, and we correct the numbers below.

| Budget for one day | Start value |
|---|---|
| Kept for candidates | 3,200 units, about 2 interviews |
| For students and visitors | 6,800 units, about 4 interviews by voice or 22 typed. Visitors get at most 1,000 of them. |
| One person | 2 full interviews and 5 drills. 10 sources (CV, job or repo) that the finder reads, or 40 on an own account |
| One team | 2 candidate interviews, 2 test runs and 5 drafted guides |
| One member | 5 drafted guides, also over several teams |
| All teams together | 10 drafted guides |
| Visitors | 1 question for each browser, and 3 for each network address, because a college shares one |

- The server reserves the units before an interview starts. A running interview never stops because of a budget.
- A typed interview reserves 300 units (full) or 180 (short), and the question of a visitor 60. That is 20 for each possible answer. In tests one typed answer used about 7 units.
- A coding interview reserves 525 units, 35 for each possible answer, because the judge also reads the code. In tests one answer used 8 to 18 units.
- A CV or behavioural interview reserves 340 units (full) or 170 (short), because each written question needs up to 25.
- Reading a CV used 18 to 19 units in tests, a job description 12 to 13 and a repo 67 to 76. Nothing is reserved for it. It is refused when a full interview would not fit after it.
- An interview by voice reserves 1,600 units (full) or 800 (short). A typed interview gets this amount with its first spoken piece. If the pot has too little for that, the page says so and the person types.
- The interview of a candidate or a test run takes its units from the part of the candidates: 60 for each question when typed. By voice it is 47 for each minute and 100 for the report more, and at most 1,600. The first start of a test run leaves room for one interview by voice.
- If a team has an own account, it pays for its candidates and test runs. If that account fails, the next try takes free units, because a candidate cannot repair it.
- All speech of one interview together is at most its time limit and 6 minutes more.
- A visitor types the answers.
- A reservation ends 60 minutes after the last answer. Else a forgotten interview would block the units for 7 days. The next answer after that reserves again. If the pot is empty then, the text stays on the page.
- When the budget is used up, the page says so, names the time of the next start, and offers the own account or a drill without AI.
- With an own OpenRouter account the interview uses a fixed list of models that we tested.
- A drafted guide takes its units from the part of the candidates. In tests one used 114 to 136 units. The whole site gets 10 a day, so that drafts, also many at the same moment, leave room for one interview by voice. A team with an own account pays there, at most 20 a day.
- A team has at most 100 openings.
- A daily job asks each model one test question. If a model is gone, its backup takes over and the health page shows it.

## 11. Privacy and security

| Data | Goes to | When |
|---|---|---|
| Spoken pieces | Cloudflare Workers AI | while somebody speaks. Dvara does not save them. |
| The text of a CV, a job description, and the files of a repo | Cloudflare Workers AI | once, when the student sends them. Dvara saves only the facts. |
| Facts of the setup | Cloudflare Workers AI | when a CV or behavioural interview starts |
| Questions and answers | Cloudflare Workers AI | after each answer |
| Question, points and answer | Google Gemini, free service | students only. A question can name the own project. A notice says this, and that Google can use the text. A switch turns it off. |
| The answers of a candidate or a test run, without name, email, phone, links and college | Cloudflare Workers AI, or OpenRouter if the team has an own account. Never Google. | after each answer and for the report |
| The CV of a candidate | nobody | the server finds a line of it with a fixed rule |
| The same data | OpenRouter | only when an interview runs on an own account. We ask for companies that save nothing and train on nothing. |
| That a person signs in to Dvara | GitHub or Google | at the sign-in |
| IP address | Hugging Face | when the browser loads the voice, in most cases once |
| Repo names | GitHub | when a student reads a repo in the browser |
| Code runs, face check, PDF reading | nobody | they run in the browser |

| Kept | How long |
|---|---|
| Flag pictures | 30 days |
| All other data of a candidate, and a test run | 180 days after the interview, until the candidate says no, or until the opening or the team is deleted |
| Data of a student | until the student deletes it. Deleting the account deletes everything at once. |
| A sign-in | 14 days, or until the person signs out |
| A member invite | 30 days after its end |
| A visitor's question | 24 hours |
| The hash of a network address or email that counts the starts of a day | until the day ends, and at most 24 hours longer |

Deleted data can stay a little longer in two technical copies. Neon can take the database back up to 6 hours. Each preview works on its own copy of the live database, and the copy goes away with the preview after the merge. The privacy page says both.

Rules for the build:

- Every route is closed until its row in the endpoint table opens it.
- A person who asks for a record of somebody else gets 404, not 403.
- Text from a CV, a repo, a job description or an answer is data. The models get it between marks, and they have no tools.
- Before the judge and the writer see a candidate's text, the server removes name, email, phone number, links and college.
- Code always runs in a locked frame without access to the page, the cookies or the API.
- Links for invites hold 256 random bits. The database holds only their hash.
- OpenRouter keys are encrypted in the database. The page never gets them back.

## 12. Quality rules

- **Bad network:** the user always sees a clear state, keeps the typed text and can try again. Tests cover: offline, slow, 30 s without an answer, a login page in place of the API, the same request twice, an expired sign-in, the AI service down.
- **Safe to send twice:** each answer carries its turn number. Each 'create' request carries a key that the page makes once.
- **Sizes:** 320, 375, 768 and 1280 pixels, without sideways scrolling. Coding and system design need 768 pixels or more, and the page says this before the start.
- **Look:** [DESIGN.md](../DESIGN.md). The owner chose it on 2026-12-31. Every page uses its colours, type and parts.
- **Access:** WCAG 2.2 AA. Every action works with the keyboard. Each spoken question is also text. Colour never carries a meaning alone.
- **Browsers:** the last two versions of Chrome, Edge, Firefox and Safari.
- **Tests:** each rule of the engine is a plain function with a table of cases. Model calls are replaced in tests; a separate script asks the real models.
- **Public pages** have a real title, a description, `robots.txt` and `sitemap.xml`.

## 13. Risks

Four risks were tested before any code. If one of them fails, the work stops and the owner decides.

| Risk | State on 2026-12-31 | What we do |
|---|---|---|
| C++ does not run well in the browser | **Passed** in three browser engines, also in the locked frame ([0007](adr/0007-code-in-a-locked-frame.md)) | Tell the student what is different. No problem needs deep recursion. |
| Django does not stream on Vercel | **Passed** on the real host ([0001](adr/0001-django-on-vercel.md)) | Slice 1 also proved the database connection there. |
| The listener does not understand the owner's accent or technical words | **Passed** for the words: 96% right, and 37 of 38 technical words. The time missed its limit: 1.8 s in place of 1.5 s. The owner accepted 2.5 s ([0006](adr/0006-speech.md)). | The person corrects the text before it is sent. Typing always works. |
| The judge cannot tell deep answers from surface ones | **Passed** with 120 answers: 96% right for students, 94% for recruiter interviews ([0003](adr/0003-depth-check.md)) | A rule gives the score, not the model. The report shows each quote. |

| Risk | What we do |
|---|---|
| The free units of a day are used up | Units are reserved before the start. An own account or typing helps. The page names the time of the next start. |
| A free model disappears. This happened to the first voice while we planned. | A daily test question to each model, and a backup for each job. The voice runs in the browser. |
| The free plan of the host is only for non-commercial use | The site says that it is a free student project. Nobody can pay for anything. |
| The free database has 100 compute hours a month | The health page does not ask the database, so a monitor cannot use them up. |
| Students and human graders in the public data typed their answers, and the answers are short | The score report says this openly. It does not claim more than the data shows. |
| A candidate can use a second device, and nobody sees it | The page tells the team that flags are facts, not proof. The follow-up questions ask about the candidate's own words. |
| Two builders change the same file | Each side has its own folders. Shared parts change only with a note in the pull request. |

## 14. Done means

| # | Check | Proof |
|---|---|---|
| 1 | A new student finishes a voice interview and gets a report on the live site. | recorded run |
| 2 | A team goes from a new opening to a logged decision. | recorded run |
| 3 | A page refresh in the middle loses nothing. | Playwright test |
| 4 | Each quote is in the transcript. | test over many made-up answers |
| 5 | No team can open data of another team. | test over every route |
| 6 | The comparison with human graders is public. | link in the README |
| 7 | The owner does 3 real practice interviews and says that they would use it. | the owner's word |

## 15. Slices

GitHub issues #1 to #21. The issue number is the slice number. Each slice ends on the live site.

| # | Slice | Needs |
|---|---|---|
| 1 | Live skeleton and the look | - |
| 2 | Sign-in and teams | 1 |
| 3 | Interview engine with typed answers | 2 |
| 4 | Voice | 3 |
| 5 | Limits, own account and 'try one question' | 3 |
| 6 | Question content | 3 |
| 7 | Student: setup, CV and behavioural interviews | 4, 5 |
| 8 | Student: report with quotes | 5 |
| 9 | Student: coding interview | 4, 5 |
| 10 | Student: system design interview | 9 |
| 11 | Student: retry, drills and tips | 8 |
| 12 | Student: skill map and daily plan | 7, 11 |
| 13 | Recruiter: opening and guide | 5 |
| 14 | Recruiter: invite, consent and candidate interview | 4, 7, 13 |
| 15 | Recruiter: flags and camera | 14 |
| 16 | Recruiter: candidate report | 8, 9, 10, 15 |
| 17 | Recruiter: ratings and comparison | 16 |
| 18 | Recruiter: decisions, demo workspace and deletion jobs | 17 |
| 19 | Score report with R and Quarto | 8 |
| 20 | Security, states and structure check of the whole app | 12, 18 |
| 21 | Demo, README and licence | 19, 20 |

Slices 1 to 3 come one after the other. Then 4, 5 and 6 are built at the same time. After 4 and 5, two builders work at the same time: one owns the student side (7 to 12), the other one the recruiter side (13 to 18). Two builders never write in the same app folder at the same time.

## 16. What only the owner can do

| When | Step |
|---|---|
| Done | The look. The Neon database: region Singapore, plan Free, Auth off, connected to the project `dvara`. The Vercel GitHub app has access to the repo. The Cloudflare and Google keys. The two voices and the speech clips. The three AI keys are in the Vercel project. |
| Before slice 2 | Make the sign-in apps at GitHub and Google. |
| At the end | 3 real practice interviews. Choose the licence. Say yes before the repo becomes public. |
