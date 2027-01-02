import { expect, it } from 'vitest'
import { createActor, fromCallback, fromPromise, SimulatedClock } from 'xstate'
import type { FromEar, ToEar, ToOutbox } from '../voice/ear'
import type { FromOutbox } from '../voice/outbox'
import type { VoiceName } from '../voice/speaker'
import type { Interview, Result, Step } from './calls'
import { room, type Trouble } from './machine'
import { interview, turn } from './made-up'
import { put } from './speech'

const choice = { voice: 'delia', onlyIEnd: false, device: '' } as const
const wav = new Blob()
const ready = interview({ state: 'ready', turns: [] })
const first = interview()
const second = interview({ turns: [turn(1, { answered: true }), turn(2)] })
const finished = interview({ state: 'finishing', end_reason: 'person' })
const answer = { type: 'ANSWER', body: {} as never } as const

/** A room with a made-up server, microphone and voice. Nothing happens until the test says it. */
async function enter(...plays: Interview[]) {
  const steps: Step['do'][] = []
  const sent: ToOutbox[] = []
  const toEar: string[] = []
  const said: string[] = []
  const voices: string[] = []
  let endSpeech = () => {}
  let fromEar: (event: FromEar) => void = () => {}
  let fromOutbox: (event: FromOutbox) => void = () => {}
  const clock = new SimulatedClock()
  const actors = {
    call: fromPromise<Result, { id: string; step: Step }>(async ({ input }) => {
      steps.push(input.step.do)
      const interview = plays.length > 1 ? plays.shift() : plays[0]
      return { interview: interview as Interview, fits: true }
    }),
    mouth: fromPromise<void, { text: string; voice: VoiceName }>(({ input, signal }) => {
      said.push(input.text)
      voices.push(input.voice)
      signal.addEventListener('abort', () => said.push('(stop)'))
      return new Promise((resolve) => {
        endSpeech = resolve
      })
    }),
    ear: fromCallback<ToEar, { device: string }, FromEar>(({ sendBack, receive }) => {
      toEar.push('open')
      fromEar = sendBack
      receive((message) => toEar.push(message.now))
      return () => toEar.push('close')
    }),
    outbox: fromCallback<ToOutbox, { id: string }, FromOutbox>(({ sendBack, receive }) => {
      fromOutbox = sendBack
      receive((message) => sent.push(message))
    }),
  }
  const actor = createActor(room.provide({ actors }), { input: { id: 'b1a0' }, clock })
  actor.start()
  const settled = () => new Promise((resolve) => setTimeout(resolve))
  await settled()
  const one = {
    steps,
    sent,
    toEar,
    said,
    voices,
    settled,
    /** The place in the voice region, as a text: `on.turn.hearing.open`. */
    get voice() {
      const path = (value: object | string): string =>
        typeof value === 'string'
          ? value
          : Object.entries(value)
              .map(([name, inner]) => `${name}.${path(inner)}`)
              .join()
      return path(actor.getSnapshot().value.voice).replace('on.turn.', '')
    },
    get context() {
      return actor.getSnapshot().context
    },
    send: (event: Parameters<typeof actor.send>[0]) => actor.send(event),
    wait: (seconds: number) => clock.increment(seconds * 1000),
    hear: (...types: ('SPEECH' | 'PAUSE' | 'FLUSHED')[]) => {
      for (const type of types) fromEar({ type })
    },
    piece: (turn = actor.getSnapshot().context.turn) => fromEar({ type: 'PIECE', turn, wav }),
    lose: (trouble: 'lost' | 'refused' | 'other_tab') =>
      fromEar({ type: 'MICROPHONE_LOST', trouble }),
    text: (number: number, text: string, turn = actor.getSnapshot().context.turn) =>
      fromOutbox({ type: 'TEXT', turn, number, text }),
    noText: (number: number, why?: 'full' | 'no_units') =>
      fromOutbox({ type: 'LOST', turn: actor.getSnapshot().context.turn, number, why }),
    late: () => fromOutbox({ type: 'LATE' }),
    async allow() {
      actor.send({ type: 'VOICE_ON', choice })
      fromEar({ type: 'MICROPHONE_OPEN', device: '' })
      await settled()
    },
    async endSpeech() {
      endSpeech()
      await settled()
      clock.increment(300)
    },
  }
  return one
}

/** The room in the moment when the person can speak. */
async function listen(...plays: Interview[]) {
  const one = await enter(...(plays.length > 0 ? plays : [first]))
  await one.allow()
  await one.endSpeech()
  expect(one.voice).toBe('hearing.open')
  return one
}

it('types until the person chooses the voice', async () => {
  const one = await enter(first)
  expect([one.voice, one.toEar, one.said]).toEqual(['off', [], []])
})

it('speaks the first question after the start, and listens only after the last word', async () => {
  const one = await enter(ready, first)
  await one.allow()
  expect([one.voice, one.said]).toEqual(['on.waiting', []])
  one.send({ type: 'START', voice: false })
  await one.settled()
  expect([one.voice, one.said, one.voices]).toEqual(['speaking', ['Question 1?'], ['delia']])
  expect(one.toEar).toEqual(['open'])
  await one.endSpeech()
  expect([one.voice, one.toEar]).toEqual(['hearing.open', ['open', 'hear']])
})

it('throws the sound away for a moment after the last word of the interviewer', async () => {
  const one = await enter(first)
  await one.allow()
  one.send({ type: 'DONE' })
  one.wait(0.2)
  expect([one.voice, one.toEar, one.said.at(-1)]).toEqual(['settling', ['open'], '(stop)'])
  one.wait(0.1)
  expect(one.toEar).toEqual(['open', 'hear'])
})

it('numbers the pieces and collects their texts', async () => {
  const one = await listen()
  one.piece()
  one.piece()
  expect(one.sent.map(({ turn, number }) => [turn, number])).toEqual([
    [1, 1],
    [1, 2],
  ])
  one.text(1, 'One.')
  expect(one.context.pieces.map(({ text }) => text)).toEqual(['One.', null])
})

it('goes on with the numbers after the pieces that the server knows', async () => {
  const old = [
    { number: 1, text: 'One.' },
    { number: 4, text: 'Four.' },
  ]
  const one = await listen(interview({ turns: [turn(1, { heard: old })] }))
  one.piece()
  expect(one.sent[0]?.number).toBe(5)
  expect(one.context.pieces.map(({ text }) => text)).toEqual(['One.', 'Four.', null])
})

it('looks at the server before the voice begins again', async () => {
  const one = await enter(first)
  await one.allow()
  expect(one.steps).toEqual(['look', 'look'])
})

it('the button sends the answer when all texts are there', async () => {
  const one = await listen()
  one.hear('SPEECH')
  one.send({ type: 'DONE' })
  expect([one.voice, one.toEar.at(-1)]).toEqual(['finishing.cutting', 'deaf'])
  one.piece()
  one.hear('FLUSHED')
  expect(one.voice).toBe('finishing.waiting')
  one.text(1, 'My answer.')
  expect(one.voice).toBe('finishing.complete')
})

it('asks when one text does not come, and the person decides', async () => {
  const one = await listen()
  const end = () => {
    one.piece()
    one.send({ type: 'DONE' })
    one.hear('FLUSHED')
    one.wait(7.9)
    expect(one.voice).toBe('finishing.waiting')
    one.wait(0.1)
    expect(one.voice).toBe('finishing.asking')
  }
  end()
  one.send({ type: 'GO_ON' })
  one.wait(0.3)
  expect(one.voice).toBe('hearing.open')
  end()
  one.send({ type: 'SEND_ANYWAY' })
  expect(one.voice).toBe('finishing.complete')
})

it('sends by itself after the text comes late', async () => {
  const one = await listen()
  one.piece()
  one.send({ type: 'DONE' })
  one.hear('FLUSHED')
  one.wait(8)
  one.text(1, 'My answer.')
  expect(one.voice).toBe('finishing.complete')
})

it('counts down after 4 s of silence, and sends after 3 s', async () => {
  const one = await listen()
  one.hear('SPEECH', 'PAUSE')
  one.piece()
  one.text(1, 'My answer.')
  one.wait(3.1)
  expect(one.voice).toBe('hearing.quiet')
  one.wait(0.1)
  expect(one.voice).toBe('hearing.countdown')
  one.wait(3)
  expect(one.voice).toBe('finishing.cutting')
})

it('does not count down before the person said a word that has a text', async () => {
  const one = await listen()
  one.wait(60)
  expect(one.voice).toBe('hearing.open')
  one.hear('SPEECH', 'PAUSE')
  one.piece()
  one.wait(10)
  expect(one.voice).toBe('hearing.silent')
  one.text(1, '')
  expect(one.voice).toBe('hearing.silent')
})

it.each(['HOLD', 'SPEECH'] as const)('%s stops the countdown', async (type) => {
  const one = await listen()
  one.hear('SPEECH', 'PAUSE')
  one.piece()
  one.text(1, 'My answer.')
  one.wait(5)
  expect(one.voice).toBe('hearing.countdown')
  if (type === 'HOLD') one.send({ type })
  else one.hear(type)
  one.wait(60)
  expect(one.voice).toBe('hearing.open')
  one.hear('PAUSE')
  one.wait(3.2)
  expect(one.voice).toBe('hearing.countdown')
})

it('never counts down for a person who wants to end the answer alone', async () => {
  const one = await listen()
  one.send({ type: 'CHOOSE', choice: { ...choice, onlyIEnd: true } })
  one.hear('SPEECH', 'PAUSE')
  one.piece()
  one.text(1, 'My answer.')
  one.wait(60)
  expect(one.voice).toBe('hearing.silent')
})

it('speaks the next question after the answer, with fresh pieces', async () => {
  const one = await listen(first, first, second)
  one.piece()
  one.text(1, 'My answer.')
  one.send({ type: 'DONE' })
  one.hear('FLUSHED')
  one.send(answer)
  expect(one.voice).toBe('on.waiting')
  await one.settled()
  expect([one.voice, one.said.at(-1), one.context.pieces]).toEqual(['speaking', 'Question 2?', []])
  one.text(2, 'Old words.', 1)
  expect(one.context.pieces).toEqual([])
})

it('speaks the hint, and keeps the words before it', async () => {
  const hint = interview({ turns: [turn(1, { hint: 'Think of locks.' })] })
  const one = await listen(first, first, hint)
  one.hear('SPEECH')
  one.send({ type: 'HINT', turn: 1 })
  one.piece()
  await one.settled()
  expect([one.voice, one.said]).toEqual(['speaking', ['Question 1?', 'Think of locks.']])
  expect(one.sent).toHaveLength(1)
})

it('the words before a skip do not count', async () => {
  const one = await listen(first, first, second)
  one.hear('SPEECH')
  one.send(answer)
  one.piece()
  await one.settled()
  one.piece(1)
  expect(one.sent).toEqual([])
})

it('changes to typing after three pieces without a text, and says why', async () => {
  const one = await listen()
  for (const number of [1, 2, 3, 4]) {
    one.piece()
    if (number === 2) one.text(number, 'Two.')
    else one.noText(number)
  }
  expect(one.voice).toBe('hearing.open')
  one.piece()
  one.noText(5)
  expect([one.voice, one.context.trouble, one.toEar.at(-1)]).toEqual(['off', 'listener', 'close'])
})

it('changes to typing when the answer is too long for the microphone', async () => {
  const one = await listen()
  one.piece()
  one.noText(1, 'full')
  expect([one.voice, one.context.trouble]).toEqual(['off', 'full'])
})

it.each(['refused', 'lost', 'other_tab'] satisfies Trouble[])(
  'changes to typing when the microphone is %s, and can go on later',
  async (trouble) => {
    const one = await listen()
    one.piece()
    one.lose(trouble)
    expect([one.voice, one.context.trouble]).toEqual(['off', trouble])
    one.text(1, 'The last words.')
    expect(one.context.pieces[0]?.text).toBe('The last words.')
    await one.allow()
    expect([one.voice, one.context.trouble]).toEqual(['speaking', null])
  },
)

it('the last words before the change to the keyboard still count', async () => {
  const one = await listen()
  one.hear('SPEECH')
  one.send({ type: 'VOICE_OFF' })
  one.piece()
  one.hear('FLUSHED')
  expect([one.voice, one.sent.length, one.toEar.at(-1)]).toEqual(['off', 1, 'close'])
})

it('closes the microphone at the end of the interview', async () => {
  const one = await listen(first, first, finished)
  one.send({ type: 'END' })
  await one.settled()
  expect([one.voice, one.toEar.at(-1)]).toEqual(['off', 'close'])
})

it('looks at the server when the interview went on in another window', async () => {
  const one = await listen(first, first, second)
  one.piece()
  one.late()
  await one.settled()
  expect([one.steps, one.context.turn]).toEqual([['look', 'look', 'look'], 2])
})

it('waits after a refresh for a piece that the server still works on', async () => {
  const before = interview({ turns: [turn(1, { heard: [{ number: 1, text: null }] })] })
  const after = interview({ turns: [turn(1, { heard: [{ number: 1, text: 'One.' }] })] })
  const one = await enter(before, after)
  one.wait(2)
  await one.settled()
  expect(one.context.pieces).toEqual([{ number: 1, text: 'One.' }])
  one.wait(60)
  expect(one.steps).toHaveLength(2)
})

it.each(['types', 'speaks'])('forgets a piece of a dead server when the person %s', async (way) => {
  const before = interview({ turns: [turn(1, { heard: [{ number: 1, text: null }] })] })
  const one = await enter(before, before, before, first)
  if (way === 'speaks') await one.allow()
  while (one.context.pieces.length > 0) {
    // Nobody can be done while the server still works on a part of the answer.
    expect(one.voice).toBe(way === 'speaks' ? 'on.waiting' : 'off')
    one.wait(2)
    await one.settled()
  }
  const { length } = one.steps
  one.wait(60)
  await one.settled()
  expect(one.steps).toHaveLength(length)
  if (way === 'types') return
  await one.endSpeech()
  one.piece()
  expect(one.sent.map((piece) => 'number' in piece && piece.number)).toEqual([1])
  one.text(1, 'One.')
  one.send({ type: 'DONE' })
  one.hear('FLUSHED')
  expect(one.voice).toBe('finishing.complete')
})

it('the order of the numbers decides, also when another window spoke in between', () => {
  const words = (number: number, text: string | null) => ({ number, text })
  const known = [words(1, 'One.'), words(4, null)]
  const all = put(known, [words(2, 'Two.'), words(1, null), words(4, 'Four.')])
  expect(all.map(({ number, text }) => [number, text])).toEqual([
    [1, 'One.'],
    [2, 'Two.'],
    [4, 'Four.'],
  ])
})
