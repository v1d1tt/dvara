import { afterEach, expect, it, vi } from 'vitest'
import { take } from './calls'
import { interview } from './made-up'

afterEach(() => vi.unstubAllGlobals())

it.each([
  ['an answer that waits goes on at once', true, ['PUT payer', 'POST continue']],
  ['an open question waits for the person', false, ['PUT payer']],
])('another payer: %s', async (_, can_go_on, expected) => {
  const calls: string[] = []
  vi.stubGlobal('document', { cookie: 'csrftoken=x' })
  vi.stubGlobal('fetch', async ({ method, url }: Request) => {
    calls.push(`${method} ${url.split('/').at(-1)}`)
    return Response.json(interview({ can_go_on: can_go_on && calls.length === 1 }))
  })
  await take('b1a0', { do: 'pay', own: false }, new AbortController().signal)
  expect(calls).toEqual(expected)
})
