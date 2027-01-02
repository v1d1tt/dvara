import { afterEach, expect, it } from 'vitest'
import { secondsLeft } from './clock'
import {
  heard,
  loadDraft,
  looked,
  newDraft,
  pasted,
  saveDraft,
  settle,
  signalsOf,
  typed,
} from './draft'
import { interview, turn } from './made-up'

afterEach(() => sessionStorage.clear())

const S = 1000
const draft = { ...newDraft(1, 0), text: 'My words. ' }

it('keeps the draft in the tab, and a broken one is no draft', () => {
  saveDraft('a', draft)
  expect(loadDraft('a')).toEqual(draft)
  expect(loadDraft('b')).toBeNull()
  saveDraft('a', null)
  expect(loadDraft('a')).toBeNull()
  for (const broken of ['{', '1', '{"turn":1}', 'null']) {
    sessionStorage.setItem('dvara-draft-a', broken)
    expect(loadDraft('a'), broken).toBeNull()
  }
})

it('counts the signals of a turn', () => {
  let now = newDraft(1, 0)
  now = looked(now, true, 2 * S)
  now = looked(now, true, 3 * S) // The browser says it twice.
  now = looked(now, false, 12 * S)
  now = looked(now, false, 13 * S)
  now = typed(now, 'a', 20 * S)
  now = typed(now, '', 21 * S)
  now = typed(pasted(now, 30), 'x'.repeat(30), 50 * S)
  expect(signalsOf(now)).toEqual({
    away_times: 1,
    away_seconds: 10,
    pasted_characters: 30,
    first_character_seconds: 20,
  })
  const strange = typed(looked(looked(now, true, 0), false, 1e15), 'a', -5)
  expect(signalsOf(strange).away_seconds).toBe(604_800)
})

const answered = (answer: string) => turn(1, { answered: true, answer })
const open = interview({ turns: [turn(1)] })
const second = (answer: string) => interview({ turns: [answered(answer), turn(2)] })
const thinking = (answer: string) => interview({ state: 'thinking', turns: [answered(answer)] })

it.each([
  ['the same question: nothing changes', open, false, { turn: 1, text: 'My words. ' }],
  ['the answer arrived', second('My words.'), true, { turn: 2, text: '' }],
  ['a skip arrived', second(''), true, { turn: 2, text: '' }],
  ['it arrived, but the connection was lost', second('My words.'), false, { turn: 2, text: '' }],
  ['another window was faster', second('Others.'), false, { turn: 2, text: 'My words. ' }],
  ['it arrived, and the server thinks', thinking('My words.'), false, null],
  [
    'another one arrived, and the server thinks',
    thinking('Others.'),
    false,
    { turn: 1, text: 'My words. ' },
  ],
  ['the interview is over', interview({ state: 'finishing' }), false, null],
  ['the report is complete', interview({ state: 'scored' }), false, null],
])('settles the draft: %s', (_, now, isSaved, expected) => {
  const after = settle(draft, now, isSaved, 5)
  if (expected) expect(after).toMatchObject(expected)
  else expect(after).toBeNull()
})

it('opens a draft for the first question, and the signals begin again for a new one', () => {
  expect(settle(null, open, false, 7)).toEqual(newDraft(1, 7))
  const busy = pasted(looked(draft, true, 0), 9)
  expect(settle(busy, second('Others.'), false, 7)).toEqual(newDraft(2, 7, 'My words. '))
})

it('shows the time that is left, at most five minutes for one question', () => {
  const now = interview({ seconds_left: 400, clock_runs_for: 300 })
  expect(secondsLeft(now, 0, 90 * S)).toBe(310)
  expect(secondsLeft(now, 0, 9000 * S)).toBe(100)
  expect(secondsLeft(now, 5 * S, 0)).toBe(400)
  expect(secondsLeft(interview({ seconds_left: 20 }), 0, 60 * S)).toBe(0)
  expect(secondsLeft(interview({ state: 'thinking' }), 0, 60 * S)).toBe(720)
})

it('adds the spoken words in order, and keeps what the person changed', () => {
  const words = (number: number, text: string | null) => ({ number, text })
  let now = heard(newDraft(1, 0), 1, [words(1, 'One.'), words(2, null), words(3, 'Three.')], 4 * S)
  expect([now.text, now.pieces, now.first_character_seconds]).toEqual(['One.', 1, 4])
  now = typed(now, 'Changed. ', 5 * S)
  now = heard(now, 1, [words(1, 'One.'), words(2, 'Two.'), words(3, 'Three.')], 6 * S)
  expect([now.text, now.pieces]).toEqual(['Changed. Two. Three.', 3])
  expect(heard(now, 1, [words(1, 'One.'), words(3, 'Three.')], 7 * S)).toBe(now)
  expect(heard(now, 1, [words(4, '')], 7 * S).text).toBe('Changed. Two. Three.')
  expect(heard(now, 2, [words(4, 'Other question.')], 7 * S)).toBe(now)
})

it('takes the spoken words also into a draft from before this field existed', () => {
  const { pieces: _, ...old } = draft
  const now = heard(old as typeof draft, 1, [{ number: 1, text: 'And more.' }], 0)
  expect(now.text).toBe('My words. And more.')
})
