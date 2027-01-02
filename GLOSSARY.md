# Glossary

Each word below has one meaning everywhere in Dvara: in the code, the database, the pages and the documents. If the code needs a new word, add it here first.

## People and teams

| Word | Meaning |
|---|---|
| **Person** | Somebody with an account. One person can practise as a student and also be a member of teams. |
| **Newcomer** | A person whose first sign-in is not complete: the name or '18 or older' is still missing. |
| **Sign-in way** | An account at GitHub or Google that a person signs in with. A person has one or both. |
| **Student** | A person who uses the practice side. |
| **Team** | A workspace for recruiters. Its data is never visible to another team. |
| **Member** | A person in a team. A member is the `owner` or a `recruiter`. A team has exactly one owner. |
| **Member invite** | A link that lets one person join a team. It works once and for 7 days. |
| **Hand-over** | The owner of a team makes another member the owner. |
| **Candidate** | Somebody who does an interview through an invite. A candidate has no account. The team sees a **label** for each one, which it writes itself. |
| **Visitor** | Somebody who is not signed in. A visitor can try one question and look at the demo workspace. |
| **Demo workspace** | A team with made-up candidates. Everybody can read it. Nobody can change it. |

## Interview

| Word | Meaning |
|---|---|
| **Interview** | One session, from the first question to the report. |
| **Mode** | Why the interview exists: `practice`, `drill`, `retry`, `candidate`, `test_run` or `trial`. |
| **Type** | The kind of a question: `cv` (CV and project), `concepts` (computer science and machine learning), `coding`, `design` (system design) or `behavioural`. |
| **Field** | One part of computer science with its own cards, for example `os` (operating systems). A person chooses fields for a concepts interview. |
| **Length** | `short` or `full`. It decides how many main questions an interview has and how long it can take. |
| **Outline** | The main questions of one interview. It is fixed before the first question. |
| **Question** | What the interviewer asks. A question is a **main question** or a **follow-up**. |
| **Point** | One idea that a deep answer explains. Each question has 3 to 5 points. |
| **Why point** | A point that says why something works, what it costs or where it fails. |
| **Fact point** | A point that a program decides, for example 'the visible tests pass'. No model decides it. |
| **Reference** | The trusted answer to a question. Points come from it. |
| **Own work** | What a CV, project or behavioural question is about. Only the person knows it, so the judge never calls it wrong. |
| **Ask** | The written question for one point. The interviewer says it word for word when the point is missing. |
| **Turn** | One question together with its answer. Turns have the numbers 1, 2, 3 and so on. |
| **Claim** | A random number that a turn gets when the server starts to work on its answer. Only the task with the newest claim may write. |
| **Draft** | The text that a person has typed and not sent. It stays in the browser tab. |
| **Sentence** | A numbered part of an answer. The server cuts each answer into sentences. |
| **Depth** | The level of one answer: `surface`, `partial` or `deep`. |
| **False claim** | A sentence that says something technically wrong about the topic. |
| **Standing** | All that the rules need to choose what comes next: the depth, the missing points, the follow-ups so far and the time that is left. |
| **Follow-up** | A question about the same main question. It is `harder`, `missing_point` or `easier`. |
| **Bridge** | One short sentence before a follow-up that takes up the person's own words. It never says if the answer was right. |
| **Hint** | Help that the interviewer gives when the person asks for it. The report shows each hint. |
| **Transcript** | All turns in order. It keeps the words as heard and the words after a correction. |
| **Signal** | A fact that the page records with a turn, for example 'the tab was left 2 times'. |

## Report

| Word | Meaning |
|---|---|
| **Skill** | The ability that a question measures, for example 'Explains trade-offs'. A report has one result per skill. |
| **Evidence** | What proves a point: a sentence, lines of code, a test result or a part of the drawing. A report keeps one piece of evidence for each point, with its exact place. |
| **Quote** | Evidence that is a sentence. The server copies it from the transcript. No model writes it. |
| **Score** | A number from 0 to 5 for one skill. A fixed rule makes it from the points. |
| **No score** | There is no number, because a number would be a guess. The reason is `not_asked` (the interview ended before the question), `not_answered` (the question was open at the end) or `not_judged` (no judge read the answer). This is different from a score of 0. |
| **Basis** | The line of the score table that gave a question its number, for example `half`. The page has one sentence for each basis. |
| **On the topic** | The answer is about what was asked. The judge decides it. It only matters for an answer without a point: on the topic is 1, another topic is 0. |
| **False claim that stays** | A wrong statement that no later answer to the same main question corrects. It lowers the score of the question by 1. |
| **Better answer** | An answer to the main question as a person would say it in an interview. The writer makes it from the reference. For own work it uses only what the person said. |
| **Open place** | A part of a better answer in square brackets. The person puts in a fact there that only they know. Not a 'gap': that belongs to a guide. |
| **Next step** | One small exercise for today, from the writer. |
| **Depth note** | One dot in the picture of a report: the level after one answer. It counts all that was said about the question until then. A harder question starts again. |
| **Report** | The result page of one interview. It never has one total score. Its numbers and quotes are there first, and the words of the writer come after them. |

## Practice

| Word | Meaning |
|---|---|
| **Setup** | The page where a student gives a CV, public code, a job description and the plan. Each part can stay empty. |
| **Profile** | What the server keeps from the setup: the facts, the names of the repos, the interview date, the level and the minutes per day. Never the texts or the code. |
| **Source** | Where a fact comes from: `cv`, `repo` or `job`. |
| **Fact** | One short statement about the person's work or about the job, with the piece of the source that proves it. The person can change it, and then their word counts. Not a 'fact point': that belongs to a question. |
| **Subject** | The project or the job that a fact is about. |
| **Repo** | A public project on GitHub that the browser of the student read. |
| **Topic** | One subject of the question content, for example `os.deadlock`. |
| **Skill map** | All topics of a student with their level and the day when they are due again. |
| **Due** | The topic must come back today, or its day has passed. |
| **Box** | The step of a topic, from 1 to 5. A higher box means a longer time until the topic comes back. |
| **Daily plan** | What to practise on each day until the interview date. |
| **Drill** | Practice of one question. It takes about 5 minutes. |
| **Retry** | A new answer to an old question. The page compares both answers. |
| **Tip** | A signal, written as advice. Only the student sees it. |

## Hiring

| Word | Meaning |
|---|---|
| **Opening** | The job that a team wants to fill. Do not call it 'role': a role is what a member has in a team. |
| **Guide** | The skills, questions and points of an opening. The first invite locks it. |
| **Lock** | From the first invite on, the guide of an opening cannot change. Every candidate gets the same one. |
| **Ready** | A guide without a gap. An interview can use it. It is worked out each time and never saved. |
| **Gap** | One thing that a guide still needs, for example 'a why point'. The page lists each gap. |
| **Drafted guide** | A guide that a model writes from the job description. The server saves nothing of it. A member reads it and saves it. Not a 'draft': that is text in the browser tab that is not saved. |
| **Private-life warning** | A note on a question about age, family, religion, health, origin and such. A fixed word rule finds it. It warns and does not stop a save. |
| **Test run** | A member does the interview of an opening, with the guide as it is saved now. It does not lock the guide, and it is never in the list of candidates. |
| **Invite** | A link for one candidate. It has an end date and opens one attempt. |
| **Attempt** | One invite of a candidate with its interview. A member can give a new attempt with a reason. The earlier ones stay in the list. |
| **Extra time** | 25, 50 or 100% more time for a candidate. It counts for the whole interview, each answer and the speech. |
| **Consent** | The candidate's yes, given after the page says what is recorded, who sees it and for how long. Its text has a version, and each version stays in the repo. |
| **Decline** | The candidate says no, before, during or after the interview. All that they gave is deleted at once. The label and the day stay. Not the decision `decline`, which a member makes. |
| **Hidden answer** | An answer as a model gets it: a fixed rule put '[name]', '[email]', '[phone]', '[link]' or '[college]' in place of what shows who it is. The saved answer stays complete. |
| **Flag** | A signal that a recruiter sees. A flag is a fact. It never changes a score. |
| **Flag picture** | The one still picture of a camera flag. The candidate can see it too. |
| **Rating** | The scores that one member gives to one interview. Other members see it only after they send their own. |
| **Decision** | One line in the decision log: `advance`, `hold` or `decline`, with a written reason. |

## AI and limits

| Word | Meaning |
|---|---|
| **Interviewer** | The side that asks the questions in an interview. The questions are written before the first one is asked. The AI job of the interviewer writes only the bridge. |
| **Judge** | The AI job that finds the sentence for each point. |
| **Writer** | The AI job that writes the reason, the better answer and the next step in a report. |
| **Finder** | The AI job that finds the facts in a CV, a repo or a job description. |
| **Asker** | The AI job that writes one question about the person's own work, before the interview starts. |
| **Drafter** | The AI job that writes a drafted guide. |
| **Listener** | The AI job that turns speech into text. |
| **Speech piece** | A part of a spoken answer, cut at a pause, at most 20 s long. It has a number, and the number decides its place in the answer. The server saves its text and never its sound. |
| **Voice** | The computer voice that speaks the questions. It runs in the visitor's browser. The person who answers chooses `delia` (American English), `aditya` (Indian English) or `device` (a voice that is already on the computer or phone). |
| **Backup** | The second model for a job. It takes over when the first one fails. |
| **Unit** | The measure for free AI use. One unit is one Cloudflare 'neuron'. |
| **Budget** | The units that the site, a person or a team can use on one day. |
| **Day** | For all limits: the UTC day. Cloudflare gives new units at 00:00 UTC. |
| **Pot** | A part of the units of one day. One pot is for candidates. The other one is for students and visitors, and visitors get only a part of it. |
| **Reservation** | The units that the server puts aside before an interview starts, so that it cannot stop in the middle. It ends 60 minutes after the last answer. The next answer then needs a new one. |
| **Start** | One started interview, drill, trial or drafted guide of a person, a team, a network address or, for drafts, of the whole site. It counts for the day, also when the interview is deleted later. |
| **Payer** | Who pays the AI of one interview: the free units or the own account. In practice only the person changes it. For a candidate or a test run the own account of the team pays, and if it fails, the next try takes free units. |
| **Own account** | The OpenRouter account of a person or a team. The budgets do not apply to it. |
| **Limit class** | How many calls in one minute a route takes from one caller. Each row of `docs/security/endpoints.md` names one. |
| **Resting model** | A model that failed three times in a row. For 30 minutes its backup goes first. |

## Code

| Word | Meaning |
|---|---|
| **Locked frame** | The part of the page where code runs. It has no network, no storage and no way to the rest of the page. |
| **Runner** | The part of the page that loads a compiler, opens the locked frame, sends it a program and checks what comes back. |
| **Coding task** | The problem of one interview, with the code of the person. It is a copy, so a later change of the problem changes no old interview. |
| **Visible test** | A test that the person sees, with its input and its right output. |
| **Hidden test** | A test that the person does not see in the room. It runs when the answer is sent. The repo is public, so it is hidden only from the page. |
| **Snapshot** | The code at one moment, with its test results and with the browser that ran them. Each answer and each run of the tests makes one. It never changes. |
| **Block** | Some lines of code that stand together, at most 10 in most programs. The judge names a block, and the server turns it into line numbers. |

## Pages

| Word | Meaning |
|---|---|
| **Question card** | The coloured card in the interview room. It shows one main question, the answer and the follow-up. |
| **Skill card** | The coloured card in a report. It shows one skill with its score, its quotes and what was missing. |

## Content

| Word | Meaning |
|---|---|
| **Card** | One concept question with its reference, points, follow-ups and sources. A part of a page is never only 'card': say 'question card' or 'skill card'. |
| **Pattern** | One fixed CV or behavioural question with its points. It is used when no model can write a question. Then the interviewer says a fact before it. It is also used when there is no setup. |
| **Terms** | The technical words of a card, problem, brief or pattern. The listener gets them, so that it hears them right. |
| **Problem** | One coding task with visible tests and hidden tests. |
| **Technique** | The way to solve a problem, for example 'two pointers'. |
| **Starter** | The code that a person gets at the start of a problem. It reads the input and prints the result. |
| **Phase** | One step of a coding or system design interview, for example 'approach'. Each phase has a fixed question. |
| **Brief** | One system design task. Do not call it 'prompt': a prompt is a text for a model. |
