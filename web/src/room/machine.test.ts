import { expect, it } from 'vitest'
import { createActor, fromPromise, SimulatedClock } from 'xstate'
import { Problem } from '../api/client'
import type { Interview, Result, Step } from './calls'
import { room } from './machine'
import { interview, turn } from './made-up'

const broken = new TypeError('no connection')
const body = { turn: 1, text: 'My words.', skip: false, signals: {} } as never
const answer = { type: 'ANSWER', body } as const

type Play = Interview | { late: Interview } | Error

/** A room whose server gives these answers, one for each call. */
async function enter(...plays: Play[]) {
  const steps: Step['do'][] = []
  const call = fromPromise<Result, { id: string; step: Step }>(async ({ input }) => {
    steps.push(input.step.do)
    const play = plays.shift()
    if (!play) throw new Error('One call too many')
    if (play instanceof Error) throw play
    return 'late' in play ? { interview: play.late, fits: false } : { interview: play, fits: true }
  })
  const clock = new SimulatedClock()
  const actor = createActor(room.provide({ actors: { call } }), { input: { id: 'b1a0' }, clock })
  actor.start()
  const settled = () => new Promise((resolve) => setTimeout(resolve))
  await settled()
  return {
    steps,
    clock,
    settled,
    get state() {
      return actor.getSnapshot().value.interview
    },
    get context() {
      return actor.getSnapshot().context
    },
    async send(event: Parameters<typeof actor.send>[0]) {
      actor.send(event)
      const during = actor.getSnapshot().value.interview
      await settled()
      return during
    },
  }
}

const ready = interview({ state: 'ready', turns: [] })
const listening = interview()
const next = interview({ turns: [turn(1, { answered: true }), turn(2)] })
const thinking = interview({ state: 'thinking', turns: [turn(1, { answered: true })] })
const failed = { ...thinking, can_go_on: true }
const finished = interview({ state: 'finishing', end_reason: 'person' })

it.each([
  ['ready', ready],
  ['listening', listening],
  ['thinking', thinking],
  ['failed', failed],
  ['finished', finished],
  ['offline', broken],
  ['offline', new Problem(500, '')],
  ['gone', new Problem(404, 'not_found')],
  ['gone', new Problem(401, 'sign_in')],
])('opens in the state %s', async (state, play) => {
  expect((await enter(play)).state).toBe(state)
})

it('goes through an interview', async () => {
  const one = await enter(ready, listening, listening, next, finished)
  expect(await one.send({ type: 'START', voice: false })).toBe('sending')
  await one.send({ type: 'HINT', turn: 1 })
  expect([one.state, one.context.isSaved]).toEqual(['listening', false])
  await one.send(answer)
  expect([one.state, one.context.isSaved, one.context.interview]).toEqual(['listening', true, next])
  await one.send({ type: 'END' })
  expect(one.state).toBe('finished')
  expect(one.steps).toEqual(['look', 'start', 'hint', 'answer', 'end'])
})

it('sends nothing twice while a call is on the way', async () => {
  const one = await enter(listening, next)
  const two = [one.send(answer), one.send(answer), one.send({ type: 'END' })]
  await Promise.all(two)
  expect(one.steps).toEqual(['look', 'answer'])
})

it('says that the interview went on in another window', async () => {
  const one = await enter(listening, { late: next }, next)
  await one.send(answer)
  expect([one.state, one.context.wentOn, one.context.isSaved]).toEqual(['listening', true, false])
  await one.send(answer)
  expect(one.context.wentOn).toBe(false)
})

it('looks first when the connection was lost, so it sends nothing twice', async () => {
  const one = await enter(listening, broken, broken, next)
  await one.send(answer)
  expect(one.state).toBe('offline')
  expect(await one.send(answer)).toBe('offline')
  await one.send({ type: 'TRY_AGAIN' })
  expect(one.state).toBe('offline')
  await one.send({ type: 'TRY_AGAIN' })
  expect([one.state, one.context.interview]).toEqual(['listening', next])
  expect(one.steps).toEqual(['look', 'answer', 'look', 'look'])
})

it('stays at the question when the server refuses the text', async () => {
  const one = await enter(listening, new Problem(422, 'input'))
  await one.send(answer)
  expect([one.state, one.context.isSaved]).toEqual(['listening', false])
  expect(one.context.error).toBeInstanceOf(Problem)
})

it('looks again while the server thinks', async () => {
  const one = await enter(thinking, thinking, next)
  for (const state of ['thinking', 'listening']) {
    one.clock.increment(2000)
    await one.settled()
    expect(one.state).toBe(state)
  }
})

it('tries again or ends after the models failed', async () => {
  const one = await enter(failed, failed, finished)
  await one.send({ type: 'TRY_AGAIN' })
  expect(one.state).toBe('failed')
  await one.send({ type: 'END' })
  expect(one.state).toBe('finished')
  expect(one.steps).toEqual(['look', 'continue', 'end'])
})

it('asks again after too many calls, and does not say that the interview is gone', async () => {
  const one = await enter(new Problem(429, 'slow_down', [], 24), listening)
  expect(one.state).toBe('offline')
  await one.send({ type: 'TRY_AGAIN' })
  expect(one.state).toBe('listening')
})

it('keeps the text when no units are left, and another payer goes on', async () => {
  const empty = new Problem(429, 'pot_empty', [], 3600)
  const one = await enter(listening, empty, { ...listening, own_account: true }, next)
  await one.send(answer)
  expect([one.state, one.context.isSaved, one.context.error]).toEqual(['listening', false, empty])
  await one.send({ type: 'PAY', own: true })
  expect([one.state, one.context.error, one.context.isSaved]).toEqual(['listening', null, false])
  await one.send(answer)
  expect(one.context.isSaved).toBe(true)
  expect(one.steps).toEqual(['look', 'answer', 'pay', 'answer'])
})

it('waits while another call writes the questions', async () => {
  const preparing = { ...ready, type: 'cv', is_preparing: true } as const
  const now = await enter(preparing, preparing, listening)
  expect(now.state).toBe('thinking')
  now.clock.increment(2000)
  await now.settled()
  expect(now.state).toBe('thinking')
  now.clock.increment(2000)
  await now.settled()
  expect(now.state).toBe('listening')
  expect(now.steps).toEqual(['look', 'look', 'look'])
})

it('can start again when nobody could write the questions', async () => {
  const now = await enter(ready, new Problem(503, 'questions_failed'), listening)
  await now.send({ type: 'START', voice: false })
  expect(now.state).toBe('ready')
  expect(now.context.error).toMatchObject({ code: 'questions_failed' })
  await now.send({ type: 'START', voice: false })
  expect(now.state).toBe('listening')
})
