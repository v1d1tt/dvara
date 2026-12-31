import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { colors, lift, lightButton, rounded, typography } from './tokens'

const design = readFileSync('../DESIGN.md', 'utf8')
const values = parse(design.split('---')[1] ?? '')

describe('the token file has the values of DESIGN.md', () => {
  it('colours', () => expect(colors).toEqual(values.colors))
  it('type', () => expect(typography).toEqual(values.typography))
  it('corners', () => expect(rounded).toEqual(values.rounded))
  it('light button', () =>
    expect(lightButton).toBe(values.components['button-light'].backgroundColor))
  it('shadow', () => expect(design).toContain(`\`${lift}\``))
})

it('no other file holds a colour', () => {
  const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter(
    (name) => /\.(tsx?|css)$/.test(name) && !name.startsWith(join('ui', 'tokens')),
  )
  const withColour = files.filter((name) =>
    /oklch\(|rgba?\(|hsla?\(|#[0-9a-f]{3,8}\b/i.test(readFileSync(join('src', name), 'utf8')),
  )
  expect(files.length).toBeGreaterThan(5)
  expect(withColour).toEqual([])
})
