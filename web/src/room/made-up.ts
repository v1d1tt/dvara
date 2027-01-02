import type { Interview, Turn } from './calls'

/** Made-up data for the tests of this folder. */
export const turn = (number: number, change: Partial<Turn> = {}): Turn => ({
  number,
  position: number,
  is_follow_up: false,
  skill: 'Databases',
  bridge: '',
  question: `Question ${number}?`,
  hint: '',
  heard: [],
  answer: '',
  skipped: false,
  answered: false,
  phase: '',
  ...change,
})

export const interview = (change: Partial<Interview> = {}): Interview => ({
  id: 'b1a0',
  type: 'concepts',
  mode: 'practice',
  opening: null,
  state: 'listening',
  length: 'short',
  skills: ['Databases', 'Operating systems', 'Databases'],
  minutes: 12,
  created_at: '2027-01-01T10:00:00Z',
  ends_at: '2027-01-08T10:00:00Z',
  end_reason: null,
  own_account: false,
  own_account_problem: '',
  turns: [turn(1)],
  is_preparing: false,
  can_go_on: false,
  seconds_left: 720,
  clock_runs_for: 300,
  task: null,
  ...change,
})
