import { describe, expect, test } from 'vitest'
import {
  draftOf,
  type Gap,
  gapTarget,
  gapText,
  guideOf,
  minutesOf,
  moved,
  newQuestion,
  same,
  withoutPoint,
} from './guide'

const question = { ...guideOf([{ key: 'k', name: '', questions: [newQuestion()] }]) }
const guide = {
  skills: [{ name: 'Databases', questions: question.skills[0]?.questions ?? [] }],
}

describe('the draft of a guide', () => {
  test('the server gets no keys, and the same guide stays the same', () => {
    const draft = draftOf(guide)
    expect(guideOf(draft)).toEqual(guide)
    expect(JSON.stringify(guideOf(draft))).not.toContain('"key"')
    expect(same(guide, guideOf(draft))).toBe(true)
  })

  test('a save keeps the key of each place, so an open question stays open', () => {
    const before = draftOf(guide)
    const after = draftOf(guide, before)
    expect(after[0]?.questions[0]?.key).toBe(before[0]?.questions[0]?.key)
    expect(after[0]?.questions[0]?.points[2]?.key).toBe(before[0]?.questions[0]?.points[2]?.key)
  })

  test('a move at an end changes nothing', () => {
    expect(moved([1, 2, 3], 0, -1)).toEqual([1, 2, 3])
    expect(moved([1, 2, 3], 2, 1)).toEqual([1, 2, 3])
    expect(moved([1, 2, 3], 2, -1)).toEqual([1, 3, 2])
  })

  test('a removed point leaves the easier question, and later numbers move down', () => {
    const one = { ...newQuestion(), easier: { question: 'Less?', points: [1, 3] } }
    expect(withoutPoint(one, 0).easier?.points).toEqual([2])
    expect(withoutPoint(one, 1).easier?.points).toEqual([1, 2])
  })

  test('the minutes are the sum of the questions', () => {
    const draft = draftOf(guide)
    expect(minutesOf([...draft, ...draft])).toBe(10)
  })

  test('each line of the list names its place and leads to it', () => {
    const draft = draftOf(guide)
    const gap: Gap = { code: 'question_text', skill: 0, question: 0 }
    expect(gapText(gap, draft)).toBe('Databases, question 1: Write the question.')
    const key = draft[0]?.questions[0]?.key
    expect(gapTarget(gap, draft)).toEqual({ open: key, id: `${key}-text` })
    expect(gapTarget({ code: 'no_skill', skill: null, question: null }, draft).id).toBe('add-skill')
  })
})
