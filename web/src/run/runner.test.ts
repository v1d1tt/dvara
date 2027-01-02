import { expect, test, vi } from 'vitest'
import { checked } from './runner'

vi.mock('./tools', () => ({}))

const GOOD = { why: 'end', code: 0, line: 0, kind: '', out: '5', err: '' }

test('a result from the frame passes', () => {
  expect(checked(GOOD)).toEqual(GOOD)
})

test.each([null, undefined, 5, 'end', [], {}, { why: 'right' }, { why: ['end'], code: 0 }])(
  'the frame sent %j, and that counts as a crash',
  (value) => {
    expect(checked(value).why).toBe('crash')
  },
)

test('only texts and numbers come through, and with a limit', () => {
  const found = checked({
    ...GOOD,
    out: 'x'.repeat(2_000_000),
    err: {},
    code: '0',
    line: -4,
    kind: 7,
  })
  expect(found.out).toHaveLength(1_100_000)
  expect(found).toMatchObject({ err: '', code: 0, line: 0, kind: '' })
  expect(checked({ ...GOOD, passed: true })).not.toHaveProperty('passed')
})
