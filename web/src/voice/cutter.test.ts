import { expect, it } from 'vitest'
import { type Cut, Cutter } from './cutter'

const RATE = 16_000

/** Made-up speech: loud syllables with short quiet gaps, over the noise of a room. */
function sound(parts: [seconds: number, kind: 'speech' | 'room'][], room = 0.002) {
  const samples: number[] = []
  let random = 1
  for (const [seconds, kind] of parts) {
    for (let i = 0; i < seconds * RATE; i++) {
      random = (random * 48271) % 2147483647
      const noise = (random / 2147483647 - 0.5) * 2 * room
      const isGap = i % 4800 > 4000
      const voice = kind === 'speech' && !isGap ? 0.2 * Math.sin(i / 8) : 0
      samples.push(noise + voice)
    }
  }
  return new Float32Array(samples)
}

function cut(samples: Float32Array, end = true) {
  const cuts: Cut[] = []
  const cutter = new Cutter(RATE, (cut) => cuts.push(cut))
  // The browser gives 128 samples at a time.
  for (let i = 0; i < samples.length; i += 128) cutter.push(samples.subarray(i, i + 128))
  if (end) cutter.flush()
  return {
    cutter,
    cuts,
    kinds: cuts.filter(({ type }) => type !== 'level').map(({ type }) => type),
    lengths: cuts.flatMap((one) => (one.type === 'piece' ? [one.samples.length / RATE] : [])),
  }
}

it('sends nothing for silence', () => {
  expect(cut(sound([[10, 'room']])).kinds).toEqual([])
  expect(cut(new Float32Array(RATE * 5)).kinds).toEqual([])
})

it('ends a piece at a pause, and keeps a little sound around the words', () => {
  const { kinds, lengths } = cut(
    sound([
      [2, 'room'],
      [3, 'speech'],
      [1.5, 'room'],
      [2, 'speech'],
      [1, 'room'],
    ]),
    false,
  )
  expect(kinds).toEqual(['speech', 'pause', 'piece', 'speech', 'pause', 'piece'])
  expect(lengths[0]).toBeCloseTo(3.6, 0)
  expect(lengths[1]).toBeCloseTo(2.6, 0)
})

it('does not cut at a short pause', () => {
  const parts = sound([
    [1, 'room'],
    [2, 'speech'],
    [0.5, 'room'],
    [2, 'speech'],
    [1, 'room'],
  ])
  expect(cut(parts).lengths).toHaveLength(1)
})

it('joins a short piece with the next one', () => {
  const { kinds, lengths } = cut(
    sound([
      [1, 'room'],
      [0.6, 'speech'],
      [1.2, 'room'],
      [2, 'speech'],
      [1, 'room'],
    ]),
    false,
  )
  expect(kinds).toEqual(['speech', 'pause', 'speech', 'pause', 'piece'])
  expect(lengths[0]).toBeGreaterThan(4)
})

it('gives a single word its text when nothing follows', () => {
  const parts = sound([
    [1, 'room'],
    [0.5, 'speech'],
    [3, 'room'],
  ])
  expect(cut(parts, false).lengths).toHaveLength(1)
})

it('cuts long speech, at most 20 s for a piece, and loses nothing', () => {
  const { lengths } = cut(
    sound([
      [1, 'room'],
      [50, 'speech'],
      [1, 'room'],
    ]),
  )
  expect(lengths.length).toBeGreaterThanOrEqual(3)
  expect(Math.max(...lengths)).toBeLessThanOrEqual(20)
  const all = lengths.reduce((sum, one) => sum + one, 0)
  expect(all).toBeGreaterThan(50)
  expect(all).toBeLessThan(51)
})

it('cuts long speech in a quiet moment', () => {
  const pieces = cut(
    sound([
      [1, 'room'],
      [25, 'speech'],
    ]),
  ).cuts.flatMap((one) => (one.type === 'piece' ? [one.samples] : []))
  const end = pieces[0]?.slice(-160) ?? []
  expect(Math.max(...end)).toBeLessThan(0.01)
})

it('a click is no speech', () => {
  const samples = sound([[4, 'room']])
  samples.fill(0.5, RATE, RATE * 1.05)
  expect(cut(samples).kinds).toEqual([])
})

it('hears speech in a loud room', () => {
  const parts: Parameters<typeof sound>[0] = [
    [3, 'room'],
    [3, 'speech'],
    [2, 'room'],
  ]
  expect(cut(sound(parts, 0.02), false).kinds).toEqual(['speech', 'pause', 'piece'])
})

it('the end gives the last words at once, and then starts from zero', () => {
  const words = sound([
    [1, 'room'],
    [1.5, 'speech'],
  ])
  const { cutter, cuts, lengths } = cut(words)
  expect(lengths).toHaveLength(1)
  cutter.flush()
  expect(cuts.filter(({ type }) => type === 'piece')).toHaveLength(1)
})
