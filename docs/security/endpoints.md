# All routes

One row for each route: who can call it, what comes in, which limit it has, and the slice that builds it. A test fails when the server has a route without a row here, or a row without a route after its slice is merged.

## Rules for every route

1. **Closed by default.** A route without a rule for 'who' refuses everybody. All rules are in one file, `server/config/access.py`, and a test compares each route with this table.
2. **Own records only.** Each query starts from the caller. A foreign or unknown ID gives 404. A member without the right gets 403.
3. **Input** goes through a Pydantic schema with sizes. Unknown fields give 422.
4. **Output** goes through a schema too. No route returns a whole database row. Every answer says `Cache-Control: no-store`.
5. **Writes** need the CSRF header, also without a sign-in. One place checks it for all routes (`server/config/middleware.py`). Reads change nothing.
6. **Safe to send twice.** 'Create' calls carry a key that the page makes once. Answers carry the turn number.
7. **Errors** are short: `{"code": "..."}`. The page has the words. Never a stack trace.
8. **Tests** for each route: not signed in, wrong role, record of another user, broken input, over the limit.

## Who

| Word | Meaning |
|---|---|
| all | Everybody, also without sign-in |
| newcomer | Signed in. The name and '18 or older' may still be missing. A newcomer can read, complete and delete the own account and sign out, nothing else. |
| person | Signed in, with a name and '18 or older' |
| holder | The person, candidate or visitor that the interview belongs to |
| member | A member of the team that the record belongs to. For the demo workspace everybody can read. |
| owner | The owner of that team |
| candidate | Has the cookie of exactly one invite. The cookie of a visitor works in the same way for one trial question. |
| job | Knows the secret of the scheduled jobs |

## Limits

| Class | Limit |
|---|---|
| none | No counter: the answer needs no database, or the server saves it for 60 s |
| read | 120 a minute for each caller |
| write | 30 a minute for each caller |
| open | 20 a minute for each IP address |
| speech | 60 pieces a minute for each interview |
| ai | 20 a minute for each caller, and the units of the budget |

A caller is the person. Without a sign-in it is the interview of the cookie, or else the network address. Each call counts, also a refused one. Over the limit the answer is 429 with `Retry-After` and the same number in the body. A minute is a minute of the clock.

The network address comes only from the header that Vercel writes itself (`x-vercel-forwarded-for`). The database gets a keyed hash of it. For IPv6 it is the hash of the first 64 bits.

A start of an interview also needs units (ADR 0005), and it counts for the day: 2 interviews and 5 drills for a person, 3 questions for a network address.

## Public

| Route | Who | Input | Limit | Slice |
|---|---|---|---|---|
| GET /api/health | all | - | none | 1 |
| GET /api/health/database | all | - | none, saved for 60 s | 1 |
| GET /api/health/models | all | - | none, saved for 60 s | 5 |
| GET /api/budget | all | - | none, saved for 60 s | 5 |
| POST /api/trial | all | type | open, each day 1 for a browser and 3 for a network address | 5 |

## Sign-in

| Route | Who | Input | Limit | Slice |
|---|---|---|---|---|
| GET /api/sign-in | all | - | none | 2 |
| POST /_allauth/browser/v1/auth/provider/redirect | all | provider, way back | open | 2 |
| GET /accounts/github/login/callback/ | all | code, state | open | 2 |
| GET /accounts/google/login/callback/ | all | code, state | open | 2 |

`GET /api/sign-in` says which sign-in ways are ready and if the caller is signed in. It also sets the cookie for the CSRF header. Without a sign-in it needs no database. Each page calls it, and a college can share one network address, so it has no counter.

django-allauth answers the other three. The package has many more routes, for example for passwords, for a typed email and for mobile apps. They stay closed, and a test reads the list of the package to prove it.

### Only on a computer and in CI

| Route | Who | Input | Limit | Slice |
|---|---|---|---|---|
| POST /api/test-sign-in | all | email | - | 2 |

This route signs anybody in as anybody, so that a test needs no GitHub and no Google. It does not exist on Vercel, also not on a preview. A test loads the live settings and proves it.

## Me

| Route | Who | Input | Limit | Slice |
|---|---|---|---|---|
| GET /api/me | newcomer | - | read | 2 |
| PATCH /api/me | newcomer | name, time zone, 18+, Google service | write | 2 |
| DELETE /api/me | newcomer | the word 'delete' | write | 2 |
| DELETE /api/me/session | newcomer | - | write | 2 |
| DELETE /api/me/sessions | newcomer | - | write | 2 |
| DELETE /api/me/sign-ins/{way} | person | - | write | 2 |
| POST /api/me/own-account | person | - | write | 5 |
| GET /api/me/own-account/callback | person | value, code | write | 5 |
| DELETE /api/me/own-account | person | - | write | 5 |

The switch for the Google service came with slice 3, together with the part that uses it.

## Teams

| Route | Who | Input | Limit | Slice |
|---|---|---|---|---|
| GET /api/teams | person | - | read | 2 |
| POST /api/teams | person | key, name | write | 2 |
| GET /api/teams/{team} | member | - | read | 2 |
| PATCH /api/teams/{team} | owner | name, contact line | write | 2 |
| DELETE /api/teams/{team} | owner | the team name | write | 2 |
| DELETE /api/teams/{team}/members/{person} | owner, or the member | - | write | 2 |
| POST /api/teams/{team}/owner | owner | person | write | 2 |
| POST /api/teams/{team}/member-invites | owner | key | write | 2 |
| DELETE /api/teams/{team}/member-invites/{invite} | owner | - | write | 2 |
| POST /api/member-invites/open | person | token | open | 2 |
| POST /api/member-invites/accept | person | token | open | 2 |
| POST /api/teams/{team}/own-account | owner | - | write | 5 |
| DELETE /api/teams/{team}/own-account | owner | - | write | 5 |

## Interviews

| Route | Who | Input | Limit | Slice |
|---|---|---|---|---|
| GET /api/interviews/choices | person | - | read | 3 |
| GET /api/interviews | person | page | read | 3 |
| POST /api/interviews | person | key, type, length, fields | ai | 3 |
| GET /api/interviews/{interview} | holder | - | read | 3 |
| DELETE /api/interviews/{interview} | person who holds it | - | write | 3 |
| POST /api/interviews/{interview}/start | holder | - | ai | 3 |
| POST /api/interviews/{interview}/answers | holder | turn, text or skip, signals | ai | 3 |
| PUT /api/interviews/{interview}/payer | person who holds it | own account or free units | write | 5 |
| POST /api/interviews/{interview}/hint | holder | turn | ai | 3 |
| POST /api/interviews/{interview}/end | holder | - | write | 3 |
| POST /api/interviews/{interview}/continue | holder | - | ai, only after the AI failed or for a report | 3 |
| POST /api/interviews/{interview}/speech | holder | turn, piece number, WAV (16 kHz, one channel, 16 bit, at most 21 s and 700 KB) | speech, and the units of the budget. One turn: 40 pieces and 6 minutes. One interview: its time limit and 6 minutes more. A visitor gets 403, because that question is typed. | 4 |
| PUT /api/interviews/{interview}/code | holder | version, language, code (6,000 characters), test results as yes or no | write | 9 |
| GET /api/interviews/{interview}/hidden-tests | holder | - | read | 9 |
| PUT /api/interviews/{interview}/drawing | holder | turn, drawing | write | 10 |
| GET /api/interviews/{interview}/report | holder, but never a candidate | - | read | 8 |

A call that does not fit the state changes nothing. It gets 409 with the current state, so the page can go on from there. While an interview runs, no answer holds a point, a level or the reference text: the interviewer never says what is right. Only the report names them, and it gives 409 until the interview is over. A visitor gets the report of the one question in the same way, without the words of the writer. A candidate gets 404 for it, also with the right cookie.

`POST .../continue` also starts the report, or tries it again. `PUT .../payer` also changes who pays for it. Both stay within the same limits.

`GET /api/me/own-account/callback` is a read that writes, because OpenRouter sends the browser there. A random value in the address does the work of the CSRF header: it belongs to one session, works once and only for 10 minutes.

## Practice

| Route | Who | Input | Limit | Slice |
|---|---|---|---|---|
| GET /api/practice/profile | person | - | read | 7 |
| PUT /api/practice/plan | person | interview date, level, minutes per day | write | 7 |
| PUT /api/practice/cv | person | the text of the CV, at most 20,000 characters. Never the PDF | ai, and 10 sources a day for a person on the free units; on an own account 40 | 7 |
| DELETE /api/practice/cv | person | - | write | 7 |
| PUT /api/practice/job | person | the text of the job description, at most 10,000 characters | ai, and 10 sources a day for a person on the free units; on an own account 40 | 7 |
| DELETE /api/practice/job | person | - | write | 7 |
| POST /api/practice/repos | person | name, commit, at most 13 files with 200 KB together. No file that can hold a secret | ai, and 10 sources a day for a person on the free units; on an own account 40 | 7 |
| DELETE /api/practice/repos/{repo} | person | - | write | 7 |
| POST /api/practice/facts | person | source, repo, subject, text | write | 7 |
| PATCH /api/practice/facts/{fact} | person | subject, text | write | 7 |
| DELETE /api/practice/facts/{fact} | person | - | write | 7 |
| POST /api/practice/drills | person | topic | ai | 11 |
| POST /api/practice/retries | person | question | ai | 11 |
| GET /api/practice/questions/{question}/answers | person | - | read | 11 |
| POST /api/practice/self-checks | person | topic, points that I named | write | 11 |
| GET /api/practice/map | person | - | read | 12 |
| GET /api/practice/plan | person | - | read | 12 |

## Hiring

| Route | Who | Input | Limit | Slice |
|---|---|---|---|---|
| GET /api/teams/{team}/openings | member | state | read | 13 |
| POST /api/teams/{team}/openings | member | key, title, description, contact line, next steps, camera | write | 13 |
| GET /api/openings/{opening} | member | - | read | 13 |
| PATCH /api/openings/{opening} | member | version, title, description, contact line, next steps, camera, state | write, 409 when somebody else saved | 13 |
| DELETE /api/openings/{opening} | owner | the title | write | 13 |
| POST /api/openings/{opening}/draft | member | wishes | ai, and on the free units 5 drafts a day for a team and for a member, 10 for all teams together; on an own account 20 for a team | 13 |
| PUT /api/openings/{opening}/guide | member | version, guide | write, 409 when somebody else saved or the guide is locked | 13 |
| POST /api/openings/{opening}/copy | member | key | write | 13 |
| GET /api/openings/{opening}/cards | member | - | read | 13 |
| POST /api/openings/{opening}/test-runs | member | key | ai, and on the free units 2 a day for a team | 14 |
| POST /api/openings/{opening}/invites | member | key, label, end date, extra time | write | 14 |
| PATCH /api/invites/{invite} | member | end date, stop | write | 14 |
| POST /api/invites/{invite}/attempts | member | key, reason, end date, extra time | write | 14 |
| GET /api/openings/{opening}/candidates | member | - | read | 14 |
| GET /api/candidates/{candidate} | member | - | read | 16 |
| DELETE /api/candidates/{candidate} | member | the label | write | 16 |
| GET /api/candidates/{candidate}/hidden-tests | member | - | read | 16 |
| POST /api/candidates/{candidate}/test-results | member | results | write | 16 |
| GET /api/flags/{flag}/picture | member | - | read | 15 |
| GET /api/candidates/{candidate}/rating | member | - | read, only the own rating | 17 |
| PUT /api/candidates/{candidate}/rating | member | scores, reasons | write, 409 when sent | 17 |
| POST /api/candidates/{candidate}/rating/send | member | - | write | 17 |
| GET /api/candidates/{candidate}/scores | member who sent a rating | - | read, else 403 with a reason | 17 |
| GET /api/openings/{opening}/comparison | member | - | read | 17 |
| GET /api/openings/{opening}/decisions | member | - | read | 18 |
| POST /api/openings/{opening}/decisions | member | candidate, outcome, reason | write | 18 |

A member of another team gets 404 on each route of an opening, the same as for an opening that does not exist. The draft route saves no guide: it gives the draft to the page, and the member saves it with `PUT .../guide`. A team with an own account pays the draft there. A team has at most 100 openings: after that, create and copy answer 409.

The answer to a new invite or a new attempt is the only one that holds the token. The list of candidates holds no answer, no score and no name that a candidate typed. A test run opens only while the person is in the team.

`GET /api/candidates/{candidate}` never holds the AI scores. They have their own route, which stays closed until the caller has sent a rating.

## Candidate

| Route | Who | Input | Limit | Slice |
|---|---|---|---|---|
| POST /api/candidate/open | all | token | open | 14 |
| POST /api/candidate/consent | all | token, name, consent text version, the tick | open | 14 |
| POST /api/candidate/decline | all | token | open. Deletes the answers. | 14 |
| PUT /api/candidate/cv | candidate | CV text | write | 14 |
| POST /api/candidate/flags | candidate | kind, time, picture | write, 20 pictures for each interview | 15 |
| GET /api/candidate/pictures | candidate | - | read | 15 |
| GET /api/candidate/pictures/{flag} | candidate | - | read | 15 |

A candidate also uses the routes of an interview (`holder`) with the cookie, but never the report. On the free units 2 candidates of a team can start each day.

A link that is wrong, stopped, over or used gets 404 `link_closed`, always the same and without a name. Only the browser that did the interview still sees its last page. `decline` always answers 204, so nobody learns from it if a link exists. A newer browser gets a new cookie, and the cookie before it opens nothing any more.

The token stands behind a `#` in the link (`/i#token`). A browser never sends that part to a server, so it does not appear in logs. The page sends it in the body.

## Jobs

| Route | Who | Input | Limit | Slice |
|---|---|---|---|---|
| GET /api/jobs/check-models | job | - | once a day | 5 |
| GET /api/jobs/delete-old | job | - | twice a day | 1 |

## Attacks that the tests try

| # | Attack | Where |
|---|---|---|
| 1 | Script in a name, an answer, code or a drawing | every page that shows text |
| 2 | Another ID in the address | every route with an ID |
| 3 | Guess `/admin` | there is no admin page |
| 4 | Look for a key in the page files | build check in CI |
| 5 | Orders to the AI in a CV, a repo, a job description or an answer | judge, writer, interviewer |
| 6 | Extra fields such as `role: owner` | every write |
| 7 | Send own scores, points or test results | answers, code, ratings |
| 8 | Call a job or a callback directly | jobs, own account, sign-in |
| 9 | Send the same call 100 times at once | answers, invites, reservations, ratings |
| 10 | Negative, zero and huge numbers | extra time, minutes, page, scores |
| 11 | Guess an invite token | open, consent, accept |
| 12 | Database text in a search field | names, labels, filters |
| 13 | Keys in the repo | secret scan in CI and at GitHub |
| 14 | A file that is not a picture or not a WAV | speech, flags |
| 15 | Code that tries to reach the page, the cookies or the API | locked frame |
| 16 | Read AI scores before the own rating | candidate page, comparison |
