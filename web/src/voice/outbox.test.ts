import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { type FromOutbox, Outbox, type Reply } from './outbox'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

type Play = [after: number, reply: Reply]
const wav = new Blob()
const text = (text: string): Reply => ({ is: 'text', text })
const lost: Reply = { is: 'lost' }

/** An outbox whose server answers each piece with its own list, one entry for each try. */
function open(plays: Record<number, Play[]>) {
  const told: FromOutbox[] = []
  const tries: number[] = []
  const outbox = new Outbox(
    async (_, number) => {
      tries.push(number)
      const [after, reply] = plays[number]?.shift() ?? [0, lost]
      await new Promise((resolve) => setTimeout(resolve, after))
      return reply
    },
    (message) => told.push(message),
  )
  const texts = () =>
    told.map((one) => (one.type === 'TEXT' ? one.text : `${one.type.toLowerCase()}`))
  return { outbox, tries, texts, told }
}

it('the number of the piece decides, not the order of the answers', async () => {
  const { outbox, texts } = open({
    1: [[900, text('one')]],
    2: [[100, text('two')]],
    3: [[500, text('three')]],
  })
  for (const number of [1, 2, 3]) outbox.add(1, number, wav)
  await vi.advanceTimersByTimeAsync(800)
  expect(texts()).toEqual([])
  await vi.advanceTimersByTimeAsync(200)
  expect(texts()).toEqual(['one', 'two', 'three'])
})

it('a lost piece is sent again, and the next one waits for it', async () => {
  const { outbox, texts, tries } = open({
    4: [
      [0, lost],
      [0, lost],
      [0, text('four')],
    ],
    5: [[0, text('five')]],
  })
  outbox.add(2, 4, wav)
  outbox.add(2, 5, wav)
  await vi.advanceTimersByTimeAsync(10_000)
  expect(tries).toEqual([4, 5, 4, 4])
  expect(texts()).toEqual(['four', 'five'])
})

it('after the last try the piece is lost, and the others go on', async () => {
  const { outbox, texts, tries } = open({ 1: [], 2: [[0, text('two')]] })
  outbox.add(1, 1, wav)
  outbox.add(1, 2, wav)
  await vi.advanceTimersByTimeAsync(20_000)
  expect(tries.filter((number) => number === 1)).toHaveLength(4)
  expect(texts()).toEqual(['lost', 'two'])
})

it('the text of an old question does not come under the new one', async () => {
  const { outbox, told } = open({
    1: [
      [500, text('old')],
      [900, text('new')],
    ],
  })
  outbox.add(1, 1, wav)
  outbox.add(2, 1, wav)
  await vi.advanceTimersByTimeAsync(1000)
  expect(told).toEqual([{ type: 'TEXT', turn: 2, number: 1, text: 'new' }])
})

it('says when the interview went on without the piece, and sends it only once', async () => {
  const { outbox, texts, tries } = open({ 1: [[0, { is: 'late' }]] })
  outbox.add(1, 1, wav)
  await vi.advanceTimersByTimeAsync(20_000)
  expect([texts(), tries]).toEqual([['late'], [1]])
})
