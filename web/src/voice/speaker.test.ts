import { expect, it } from 'vitest'
import { sentencesOf, spelled } from './speaker'

it('gives a voice the spelling that it says right, and only for whole words', () => {
  expect(spelled('Is Redis fast? A Redisson lock.', 'aditya')).toBe(
    'Is Reddis fast? A Redisson lock.',
  )
  expect(spelled('A lookup in O(log n), not O(n).', 'delia')).toBe(
    'A lookup in O of log n, not O of n.',
  )
  expect(spelled('Redis in O(1)', 'device')).toBe('Redis in O(1)')
})

it('cuts a text into sentences', () => {
  expect(sentencesOf('You said 2.5 s. Why? Explain it.')).toEqual([
    'You said 2.5 s.',
    'Why?',
    'Explain it.',
  ])
})
