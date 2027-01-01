import { expect, it } from 'vitest'
import { ownPath } from './session'

it.each(['/teams', '/teams/1?a=b', '/join'])('keeps the own path %s', (path) => {
  expect(ownPath(path)).toBe(path)
})

it.each([
  '//example.com',
  '/\\example.com',
  '/\t/example.com',
  'https://example.com',
  'javascript:alert(1)',
  'teams',
  '',
  undefined,
  ['/teams'],
])('refuses %j', (path) => {
  expect(ownPath(path)).toBeUndefined()
})
