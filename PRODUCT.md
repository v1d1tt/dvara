# Product

<!-- impeccable:product-schema 1 -->

This file is the short product record for design work. The full plan is [docs/PRD.md](docs/PRD.md). If the two differ, the plan wins.

## Platform

web

## Stack

React 19 with Vite and TypeScript, vanilla-extract for styles, React Aria Components for widgets. The server is Django. The owner chose React and Django.

## Users

- **Student.** Alone at a laptop, often in the evening in a shared room, some days before a real interview. Nervous, and has little time. Wants to practise a spoken interview and to know exactly what was missing. The owner is the first one.
- **Member of a small team.** Reads several candidate reports in a row, between other work. Must rate fairly and must be able to explain a decision.
- **Candidate.** Opens a link once. Does not know the product. Wants to know what is recorded and who decides.
- **Visitor.** Has two minutes. Wants to see if this is real.

## Product Purpose

An AI interviewer holds a spoken interview, asks follow-up questions about the answers, and gives a score from 0 to 5 for each skill. Each score shows the exact sentences that it comes from. It works when a student knows the next thing to learn. It also works when two people of a team can check a score without trusting the machine.

## Positioning

A model only finds which sentence proves which point. A fixed rule, printed on the page, makes the number. The server copies the quotes, so no quote can be made up.

## Operating Context

- The interview room is used for 20 to 40 minutes without a break, mostly by voice. The eyes rest on the question and on the own words that appear.
- A report is read slowly, sentence by sentence, next to the transcript.
- Coding and system design need 768 pixels or more. Everything else works on a phone.

## Capabilities and Constraints

- Five types of questions: CV and project, concepts, live coding, system design, behavioural.
- The words are fixed in [GLOSSARY.md](GLOSSARY.md): point, depth (surface, partial, deep), evidence, quote, flag, guide, opening.
- During an interview the page never shows if an answer is right or wrong.
- There is no total score, no rank and no advice to hire.
- 'Not asked' is different from 0 and must look different.
- A flag is a fact. It must not look like an accusation.
- Free units are limited each day. The page says so openly.

## Brand Commitments

- The name is Dvara, a Sanskrit word for a door or gateway. The address is `dvara.viditarora.me`.
- Simple English, short sentences. No praise that nobody earned.

## Evidence on Hand

- No users, no quotes from users and no logos exist. Do not invent them.
- Sample interviews and candidates are made up and carry a label.
- A comparison with human graders will be public. Until then, no claim about the quality of the scores.

## Product Principles

1. Show the words first, then the number.
2. Say what happens with the data at the moment when it happens.
3. One question at a time. The room has nothing that the person does not need now.
4. A person decides. The page never decides for them.
5. If something fails, say it, keep the answer, and offer the next step.

## Accessibility & Inclusion

WCAG 2.2 AA. Every action works with the keyboard. Each spoken question is also text, and each answer can be typed. Colour never carries a meaning alone. Motion stops when the system asks for less motion.
