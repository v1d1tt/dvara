import { queryOptions } from '@tanstack/react-query'
import { api, dataOf } from '../../api/client'
import type { components } from '../../api/schema'

export type Report = components['schemas']['ReportOut']
export type SkillResult = components['schemas']['SkillResultOut']
export type Asked = components['schemas']['QuestionResultOut']
export type Quote = components['schemas']['QuoteOut']
export type Spoken = components['schemas']['SpokenOut']

const LOOK_AGAIN_MS = 2000

const day = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long' })

export const reportQuery = (interview: string) =>
  queryOptions({
    queryKey: ['report', interview],
    queryFn: ({ signal }) =>
      dataOf(
        api.GET('/api/interviews/{interview}/report', { params: { path: { interview } }, signal }),
      ),
    refetchInterval: ({ state }) => (state.data?.state === 'finishing' ? LOOK_AGAIN_MS : false),
  })

/** `go`: nobody writes, so this page asks the server to. `ask`: the person has to decide. */
export type Next = 'rest' | 'wait' | 'go' | 'ask'

export function nextOf(report: Report): Next {
  if (report.state !== 'finishing') return 'rest'
  if (!report.can_go_on) return 'wait'
  // Another try changes nothing when the own account gives no answer.
  return report.own_account_problem ? 'ask' : 'go'
}

export const noScore: Record<Exclude<Asked['no_score'], ''>, string> = {
  not_asked: 'Not asked',
  not_answered: 'Not answered',
  not_judged: 'Not read',
}

export const whyNoScore: Record<Exclude<Asked['no_score'], ''>, string> = {
  not_asked: 'The interview ended before this question, so it has no score.',
  not_answered: 'The interview ended while this question was open, so it has no score.',
  not_judged: 'No AI model could read this answer, so it has no score.',
}

/** How the scores of the questions became the score of the skill. Nothing to say for one. */
export function calculation({ questions, score }: SkillResult): string {
  const scores = questions.flatMap((one) => one.score ?? [])
  if (questions.length < 2 || scores.length === 0) return ''
  const rest = questions.length - scores.length
  const without = rest > 0 ? ` ${rest} more ${rest === 1 ? 'has' : 'have'} no score.` : ''
  if (scores.length === 1) return `1 question: ${scores[0]}.${without}`
  const mean = scores.reduce((sum, one) => sum + one, 0) / scores.length
  const list = `${scores.slice(0, -1).join(', ')} and ${scores.at(-1)}`
  const rounded = mean === score ? '' : `, rounded to ${score}`
  return `${scores.length} questions: ${list}, mean ${Number(mean.toFixed(2))}${rounded}.${without}`
}

export type Tests = NonNullable<SkillResult['tests']>

export function testsOf({ visible, visible_passed, hidden, hidden_passed }: Tests): string {
  const first = `${visible_passed} of ${visible} visible tests passed`
  return hidden > 0
    ? `${first}, and ${hidden_passed} of ${hidden} hidden ones.`
    : `${first}. The hidden ones did not run on this code.`
}

export const isWrong = ({ visible, visible_passed, hidden, hidden_passed }: Tests): boolean =>
  visible_passed + hidden_passed < visible + hidden

const rules: Record<Exclude<Asked['basis'], ''>, string> = {
  no_answer: 'You gave no answer.',
  off_topic: 'Your answer was not about the question.',
  on_topic: 'Your answer was about the question, but it showed none of the points.',
  less_than_half: 'You showed less than half of the points.',
  half: 'You showed half of the points or more. For a 4 you need three quarters of them, and one must say why.',
  most: 'You showed three quarters of the points or more, and one says why. For a 5 you need all of them and a good answer to the harder question.',
  most_points:
    'You showed three quarters of the points or more, and one says why. For a 5 you need all of them.',
  all_points: 'You showed every point.',
  all: 'You showed every point and gave a good answer to the harder question.',
}

/** The line of the fixed rule that gave the number (ADR 0004). */
export function ruleOf({ score, no_score, basis, skipped, false_claim }: Asked): string {
  if (score === null || !basis) return no_score ? whyNoScore[no_score] : ''
  const rule = basis === 'no_answer' && skipped ? 'You skipped this question.' : rules[basis]
  // Less than 0 does not exist, so at 0 points a false claim took nothing away.
  const lost = false_claim && basis !== 'off_topic' ? ' A false claim takes one point away.' : ''
  return `${score} of 5. ${rule}${lost}`
}

const reasons = {
  all_questions: 'You reached the last question.',
  time: 'The time was over.',
  person: 'You ended it.',
  stopped: 'The team stopped it.',
  end_date: 'Nobody answered for 7 days, so it ended by itself.',
}

export function summaryOf(report: Report): string {
  const { created_at, seconds_used, minutes, end_reason, skills } = report
  const used = Math.min(minutes, Math.ceil(seconds_used / 60))
  const all = skills.flatMap(({ questions }) => questions)
  const open = all.filter(({ no_score }) => ['not_asked', 'not_answered'].includes(no_score)).length
  return [
    `${day.format(new Date(created_at))}. ${used} of ${minutes} minutes used.`,
    end_reason ? reasons[end_reason] : '',
    open > 0 &&
      `The interview is not finished: you did ${all.length - open} of ${all.length} questions.`,
  ]
    .filter(Boolean)
    .join(' ')
}

export type Point = Asked['points'][number]
export type Lines = NonNullable<Point['lines']>

/** A sentence, lines of code or a test result shows it. */
export const isShown = ({ quote, lines, by_tests }: Point) => Boolean(quote || lines || by_tests)

export const pointsOf = ({ points, harder }: Asked) => [...points, ...(harder?.points ?? [])]

/** The id of a sentence in the transcript, and the end of the address that leads to it. */
export const placeOf = (turn: number, sentence: number | null) =>
  sentence === null ? `answer-${turn}` : `answer-${turn}-${sentence}`

/** The same for a line of code. */
export const placeOfLine = (turn: number, line: number) => `code-${turn}-${line}`

/** In a question about the own work the writer leaves open places: `[say here how much faster it was]`.
 * `a[i]` in an answer about code is none. */
export const hasGap = (answer: string) => /\[[a-z]{2,} [a-z]+/i.test(answer)
