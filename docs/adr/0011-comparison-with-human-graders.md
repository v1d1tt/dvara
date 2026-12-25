# 0011. A public comparison with human graders

- Status: accepted
- Date: 2026-12-25

## Context

A tool that scores people must show how good its scores are. Our own feeling is no proof. We need answers that people have already graded.

## Decision

We use the short-answer data of a data structures course at the University of North Texas: 81 open questions, 2,273 answers of students, and two human grades for each answer (Mohler, Bunescu and Mihalcea, ACL 2011, [source](https://web.eecs.umich.edu/~mihalcea/downloads.html), [copy with a description](https://huggingface.co/datasets/Viswa45/ASAG)). The field and the scale fit our own.

What the description says, and what we must handle:

- The ten assignments use a scale from 0 to 5. The two exams use 0 to 10. We divide the exam grades by 2.
- One grader was the teaching assistant of the course. The other one is an author of the paper.
- The page of the authors puts its downloads under the GPL in general. The copy says CC BY 4.0. So we publish our scores and our own points, never the answers.

- We write 3 to 5 points for each question from its reference answer, before we look at any grade.
- A script draws about 500 answers with a fixed seed. The same judge and the same rule as in the product give the scores.
- R and Quarto make the report. It answers these questions:
  1. How well does the AI agree with the humans, and how well do the two humans agree with each other?
  2. Where does the AI give too much or too little?
  3. Is the rule better than a model that gives the number directly?
  4. Is it better than two simple methods without a model (length and shared words)?
- A second part uses our own answers: the same answer 5 times, simple words against technical words, with and without personal facts, and with orders to the judge.
- The report is public with every number, also if the result is bad.

## Rules

- The main number is quadratic weighted kappa with a 95% range from resampling. We also show the mean error and a picture of all pairs.
- The questions above are fixed here, before any run. If we look at something else later, the report says so.
- The data set is not in our repo. A script gets it from the source. The repo keeps only IDs, scores and the points that we wrote.

## Limits

The answers in this data are typed and short. Spoken answers are longer and have recognition mistakes. The report says this in its first part. The depth test ([0003](0003-depth-check.md)) and the owner's own voice clips cover a small part of the gap.

## Options considered

- Only our own graded answers: we would grade our own work.
- A larger set from school essays: another field and another kind of text.
