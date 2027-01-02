# The question content of Dvara

Dvara is an AI interviewer. A person answers by voice or keyboard, a judge finds which points the answer explains, and a fixed rule makes the score. So the points decide how fair the interview is. This page says how to write them.

## The files

All places are inside `server/content`. Only cards exist so far. The examples of the other kinds are in `server/tests/examples`.

| Kind | Place | Example |
|---|---|---|
| Card: one concept question | `cards/<field>/<name>.toml` | `cards/os/deadlock.toml` |
| Problem: one coding task | `problems/<name>/` | `problems/playlist-no-repeat/` |
| Brief: one system design task | `briefs/<name>.toml` | `briefs/short-links.toml` |
| Pattern: a CV or behavioural question | `patterns/<cv or behavioural>/<name>.toml` | `patterns/cv/why-this-technology.toml` |

- `names.toml` holds the fields, techniques, skills and the fixed questions for the phases.
- `schema.py` holds every field and its limits. Read it once. `check.py` tests your files, and CI runs it.
- Read the example of your kind completely before you write. Copy its form, not its words.

## How the interview uses your texts

1. The computer voice **speaks** the question, and the page shows it.
2. The person answers. The server cuts the answer into sentences.
3. For **each point**, the judge looks for **one sentence** of the answer that explains it. A term without an explanation counts for nothing.
4. A rule makes the level. Deep: three quarters of the points, and one of them is a why point. Partial: at least one point. Surface: none.
5. Deep: the interviewer says your `harder` question, word for word. Partial: it says the `ask` question of a missing point, word for word, why points first, then from top to bottom. Surface: it says your `easier` question. A model writes only one short sentence before it, and that sentence never comes from your file.
6. The page shows your `reference` when a person practises without AI.

## Rules for all texts

- **Your own words.** Do not copy a sentence, a story, a title, an example or test data from a problem site, a book, a course or a page. Do not open problem sites to look at their texts. A well-known idea is fine, the words around it are yours.
- **Simple words and short sentences.** Many people who read this speak English as a second language. Explain a technical word when it comes for the first time in a reference.
- **Correct on this day.** For everything that changes with versions, open the current documentation first.
- An empty line starts a new paragraph. A line that starts with `- ` is an item of a list. Other line breaks do not count.
- Plain letters only: no long dashes, no arrows, no curly quotes, no double quotes inside a text, no 'e.g.'. Write `<=`, `n squared`, `O(n log n)`.
- Never write 'obviously', 'simply' or 'just'. Never praise the reader.

## Questions (they are spoken)

- 4 to 35 words, one or two sentences. No symbols: write 'percent', 'O of n', 'and'. 'C++' is allowed.
- Ask how, why, when or what goes wrong. A question that a list of words can answer is a bad question.
- Ask one thing, or two that belong together ('What is it, and what does it cost?').
- Sound like a friendly person who interviews, not like an exam.

## Points

A point is one idea that a deep answer explains.

- 3 to 5 for each question, in the order of a good explanation.
- **One idea in one point.** One spoken sentence must be able to show it. Two ideas joined by 'and' are two points.
- **Write the idea, not the topic.** Good: 'Writes get slower because the index must change too.' Bad: 'Mentions the cost of an index.'
- **More than one right answer?** Say so with 'for example ... or ...'. A person who gives another correct way must get the point too.
- No point for a name, a number or a word that a good engineer can forget. 'It is called the pigeonhole principle' is no point.
- Points must not overlap. One sentence must not show two of them.
- **Why points** (`why = true`): why it works, what it costs, or where it fails. At least one for each question, better two. Every other point says what it is or how it works.
- **`ask`: the follow-up question for this one point.** The interviewer says it word for word to a person who explained other points but not this one. 4 to 25 words, one question.
  - It asks for exactly this point and stays open for every right answer.
  - It does not give the point away. Somebody who reads only the question must not learn the point. Bad: 'Do writes get slower with an index?' Good: 'What is the price of an index?'
  - It can be understood after any answer. Why points are asked first, so do not write 'your way' when the person may not have named one yet.
  - It never says that something is missing, wrong or right.
- Test each point: a person with real experience, who never read our reference, explains this in simple words. Would they say it?

## Reference

The answer that a very good person gives by voice in about one minute: 60 to 170 words for a card, 25 to 110 words elsewhere.

- First the answer, then why, then the cost or the limit.
- **Use the word that an interviewer expects, and explain it in the same sentence.** Good: 'whether there is a cycle, so a way back to its start'. Bad: only 'a circle'. People learn these words from your texts and then say them in a real interview. At least 4 of your `terms` stand in the reference of a card, and the check counts them. In a problem, say 'linear time' or 'n squared' together with what it means.
- **Each point is explained by one sentence of its own.** The judge must find every point in your reference.
- Put a line break after each sentence.

## Harder and easier (cards and patterns)

- `harder` goes one step deeper into the **same** topic: a new situation, a limit, a mix-up. Not a new topic, and not a repeat of a main point. It has its own reference and 2 or 3 points.
- `easier` helps a person who did not know the answer: a picture from daily life or a smaller case. It must not give the answer away. `points` holds the numbers of the main points that it leads to, counted from 1.

## Terms

5 to 12 technical words that a person can say in this answer, in the usual spelling ('B-tree', 'mutex', 'O(n log n)'). They help the speech recognition. A list of only these terms must not explain anything.

## Sources (cards)

- 1 or 2 for each card. Open each one yourself and read the part that supports your reference. A source that you did not read is a fault.
- Take the official documentation, a standard (RFC, SQL, POSIX), the paper itself, a university course or an open textbook such as OSTEP. Wikipedia only as the second source.
- Link to the exact page, not to a home page. If the page does not support a claim, change the claim or the source.

## Problems

A folder with `problem.toml`, `tests.json`, `starter`, `solution` in `.cpp`, `.py` and `.js`, and one or more `wrong` files.

- **Story:** your own small story in at most 230 words. The person must understand it in one minute. The rules for the output leave exactly one right answer: say which one wins when several fit.
- **Programs** read the whole input as text and print text. The starter already reads the input and prints the result, so the person only fills in one function. All three starters look alike.
  - C++20: `#include <bits/stdc++.h>`, no exceptions, no threads, `int` or `long long`, never `long`.
  - Python: the browser runs version 3.14, and the check can run another one. Use only simple parts of the standard library.
  - JavaScript: the text stands in the variable `input`, print with `console.log`.
- **At most 1,000 levels of recursion** for the largest test. Browsers stop earlier than a computer. Choose the limits so that a natural solution stays below 900.
- **Python calls inside a built-in function end much earlier.** When a function calls itself inside `sum`, `max`, `min`, `sorted`, `map` or `__eq__`, one browser stops at about 190 levels (measured on 2027-01-01). Keep this below 150 levels, or call the function directly and keep the result in a variable. `functools.lru_cache` is fine.
- **Tests:** 2 to 4 visible ones with a short explanation, then 8 to 20 hidden ones: every border, every typical mistake, equal values, smallest and largest values, one large input that makes the simple slow way fail (more than 2 seconds in Python) when the size limit allows it. All together less than 200 KB, better less than 60 KB. The Python solution needs less than 0.7 s for each.
- **The right outputs never come from the solution.** Write a slow and simple program for them, or a second program with another idea, and compare it with the solution on a few hundred random small inputs.
- **wrong:** a program with one typical mistake. It passes all visible tests, and a hidden test finds it. Its first line names the mistake: `# Mistake: ...`.
- **Limits** are exact, and the tests keep them.
- **Phases:** the interview goes through five phases. The question of each phase is fixed in `names.toml`, so read it there. Your reference and points answer exactly this question for your problem.
  - `understand`: what the program must do, and which inputs can cause trouble.
  - `approach`: the idea, why it is right, why it is better than the simple way. Leave room for another good idea: 'for example'.
  - `code`: what must be visible in the lines of the code, and one why point for the part that matters most. The program itself adds the point 'the visible tests pass'.
  - `test`: which tests find the typical mistakes, with the right results. The program itself adds the point 'the hidden tests pass'.
  - `cost`: time and memory with the reason.
- `size`: `short` is for 20 minutes, `full` for 40 minutes, always with the talking.

## Briefs

- `short` and `full` hold two sizes of the same task. The facts are the numbers that the interviewer gives when the person asks. They must fit together: calculate them.
- Four phases. Three have a fixed question in `names.toml`. `deep_part` has its own question about the most interesting part of this system.
- A point with `full_only = true` counts only in the full size. At least 3 points stay for the short size, one of them a why point.
- There is never one right design. Points name what every good design must solve, with 'for example'.

## Patterns

- A CV question names real things of the person. It has places in braces: `{project}`, `{technology}`, `{feature}`, `{file}`, `{claim}` (a sentence or a number from the CV). The program fills them in. `fits` says for which facts the question fits.
- The points say what a strong answer to this question holds, for any project and any person.
- Never ask about health, family, religion, age, money, home or origin.

## Check your work

From the folder `server`:

```
uv run python -m content.check                     the form of all files, about 1 second
uv run python -m content.check cards/os            only one folder or file
uv run python -m content.check --run problems      also compiles and runs the programs of the problems
uv run python -m content.check --links cards/os    also opens the sources
```

You are finished when the check says 'no faults'. The check of the form does not see if a text is true or clear. A second person reads each file before it goes live.
