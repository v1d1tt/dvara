import { expect, it } from 'vitest'
import { asked, notAsked, report, skill } from './made-up'
import { calculation, hasGap, type Next, nextOf, ruleOf, summaryOf } from './report'

const scores = (...all: (number | null)[]) =>
  skill({
    questions: all.map((score, place) =>
      asked({ position: place + 1, score, no_score: score === null ? 'not_asked' : '' }),
    ),
  })

it.each([
  [[4, 3], 4, '2 questions: 4 and 3, mean 3.5, rounded to 4.'],
  [[3, 2], 3, '2 questions: 3 and 2, mean 2.5, rounded to 3.'],
  [[4, 4], 4, '2 questions: 4 and 4, mean 4.'],
  [[5, 3, 3], 4, '3 questions: 5, 3 and 3, mean 3.67, rounded to 4.'],
  [[4, null], 4, '1 question: 4. 1 more has no score.'],
  [[4, 0], 2, '2 questions: 4 and 0, mean 2.'],
  [[3], 3, ''],
  [[null], null, ''],
])('says in one line how %j became %s', (all, score, line) => {
  expect(calculation({ ...scores(...all), score })).toBe(line)
})

it('says which line of the rule gave the number', () => {
  const said = (change: Parameters<typeof asked>[0]) => ruleOf(asked(change))
  expect(said({ score: 5, basis: 'all' })).toMatch(/^5 of 5\. You showed every point/)
  expect(said({ score: 0, basis: 'no_answer' })).toBe('0 of 5. You gave no answer.')
  expect(said({ score: 0, basis: 'no_answer', skipped: true })).toBe(
    '0 of 5. You skipped this question.',
  )
  // The person skipped only a follow-up.
  expect(said({ score: 3, basis: 'half', skipped: true })).toMatch(/^3 of 5\. You showed half/)
  const wrong = { turn: 1, sentence: 1, text: 'It makes writes faster.' }
  expect(said({ score: 2, basis: 'half', false_claim: wrong })).toMatch(
    /A false claim takes one point away\.$/,
  )
  expect(said({ score: 0, basis: 'off_topic', false_claim: wrong })).not.toMatch(/one point away/)
  expect(said({ score: null, basis: '', no_score: 'not_judged' })).toMatch(/so it has no score\.$/)
})

it('says when, how long and why it ended', () => {
  expect(summaryOf(report())).toBe(
    '2 January 2027. 8 of 12 minutes used. You reached the last question.',
  )
  const early = report({
    end_reason: 'person',
    skills: [skill(), notAsked('Networks', 2), notAsked('Security', 3)],
  })
  expect(summaryOf(early)).toBe(
    '2 January 2027. 8 of 12 minutes used. You ended it. The interview is not finished: you did 1 of 3 questions.',
  )
  // The last answer can take longer than the time of the interview.
  const late = report({
    seconds_used: 900,
    end_reason: 'time',
    skills: [skill(), skill({ questions: [asked({ score: null, no_score: 'not_answered' })] })],
  })
  expect(summaryOf(late)).toBe(
    '2 January 2027. 12 of 12 minutes used. The time was over. The interview is not finished: you did 1 of 2 questions.',
  )
})

const open = { state: 'finishing', can_go_on: true } as const
it.each<[string, Parameters<typeof report>[0], Next]>([
  ['the report is complete', {}, 'rest'],
  ['the server writes', { state: 'finishing' }, 'wait'],
  ['nobody writes', open, 'go'],
  ['it failed', { ...open, failed: true }, 'go'],
  ['the account is empty', { ...open, failed: true, own_account_problem: 'no_money' }, 'ask'],
])('when %s', (_, change, next) => {
  expect(nextOf(report(change))).toBe(next)
})

it.each([
  ['It was [say here how much faster] than before.', true],
  ['[Add this from your own work: names the part that you built]', true],
  ['The loop reads a[i] and then b[i + 1] until the end.', false],
  ['An index is a sorted copy of a column.', false],
])('finds the open place in: %s', (answer, has) => {
  expect(hasGap(answer)).toBe(has)
})
