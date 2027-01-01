import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { Problem } from './client'
import { signInProblem, signInWords, words, wordsFor } from './words'

it('has words for each code that the server can send', () => {
  const code = ['config', 'accounts', 'teams']
    .flatMap((app) =>
      readdirSync(join('../server', app)).map((file) => join('../server', app, file)),
    )
    .filter((file) => file.endsWith('.py'))
    .map((file) => readFileSync(file, 'utf8'))
    .join('\n')
  const codes = [...code.matchAll(/Problem\(\s*\d+,\s*"(\w+)"/g)].map(([, one]) => one ?? '')
  expect(codes.length).toBeGreaterThan(10)
  expect(codes.filter((one) => !words.has(one))).toEqual([])
})

it('says something useful about an unknown code and about no answer', () => {
  expect(wordsFor(new Problem(500, ''))).toMatch(/Try again/)
  expect(wordsFor(new TypeError('Failed to fetch'))).toMatch(/Check your connection/)
  // The code stands in the address, so anybody can write anything there.
  expect(signInProblem('constructor')).toBe('The sign-in did not work. Try again.')
  expect([...words.values(), ...signInWords.values()].every((one) => one.endsWith('.'))).toBe(true)
})
