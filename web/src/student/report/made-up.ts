import type { Asked, Report, SkillResult, Spoken } from './report'

/** Made-up data for the tests of this folder. */
export const asked = (change: Partial<Asked> = {}): Asked => ({
  position: 1,
  question: 'What does an index do?',
  score: 3,
  no_score: '',
  basis: 'half',
  points: [
    {
      text: 'It finds a row without reading the table.',
      quote: { turn: 1, sentence: 1, text: 'It finds rows fast.' },
      by_tests: false,
    },
    { text: 'Each write must change the index too.', quote: null, by_tests: false },
  ],
  harder: null,
  false_claim: null,
  hint: false,
  skipped: false,
  better_answer: 'An index is a sorted copy of a column.',
  ...change,
})

export const skill = (change: Partial<SkillResult> = {}): SkillResult => ({
  skill: 'Databases',
  score: 3,
  no_score: '',
  reason: 'You said what an index does, but not what it costs.',
  next_step: 'Write down two costs of an index.',
  questions: [asked()],
  ...change,
})

export const notAsked = (name: string, position: number): SkillResult =>
  skill({
    skill: name,
    score: null,
    no_score: 'not_asked',
    reason: '',
    next_step: '',
    questions: [
      asked({
        position,
        question: '',
        score: null,
        no_score: 'not_asked',
        basis: '',
        points: [],
        better_answer: '',
      }),
    ],
  })

export const spoken = (number: number, change: Partial<Spoken> = {}): Spoken => ({
  number,
  position: 1,
  follow_up: '',
  skill: 'Databases',
  bridge: '',
  question: 'What does an index do?',
  hint: '',
  answer: [
    { sentence: 1, text: 'It finds rows fast.' },
    { sentence: null, text: ' ' },
    { sentence: 2, text: 'That is all.' },
  ],
  skipped: false,
  answered: true,
  judged: true,
  depth: 'partial',
  code: null,
  ...change,
})

export const report = (change: Partial<Report> = {}): Report => ({
  type: 'concepts',
  state: 'scored',
  end_reason: 'all_questions',
  created_at: '2027-01-02T10:00:00Z',
  ended_at: '2027-01-02T10:08:00Z',
  seconds_used: 450,
  minutes: 12,
  own_account: false,
  has_writer: true,
  can_go_on: false,
  failed: false,
  own_account_problem: '',
  skills: [skill()],
  turns: [spoken(1)],
  problem: null,
  ...change,
})
