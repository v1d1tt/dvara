import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { Result, Why } from '../../run/runner'
import { interview as madeUp, turn } from '../made-up'
import type { Task } from './calls'
import { Desk, isRight, type Runs, sameOutput } from './desk'

// The list of the compiler files needs the build.
vi.mock('../../run/tools', () => ({}))

const result = (out: string, why: Why = 'end', code = 0): Result => ({
  why,
  code,
  line: 0,
  kind: '',
  out,
  err: '',
})

const TASK: Task = {
  title: 'Double it',
  statement: 'Print the double.',
  input: 'One number.',
  output: 'Its double.',
  limits: ['small'],
  tests: [
    { input: '1', output: '2' },
    { input: '2', output: '4' },
  ],
  starters: { cpp: '// c', python: '# p', javascript: '// j' },
  version: 3,
  language: 'python',
  codes: { python: 'print(1)' },
  passed: [],
}
const HIDDEN = [{ input: '3', output: '6' }]

/** A runner without a browser. `plays` gives the output for each input. */
const plays = vi.fn((input: string): Result => result(String(Number(input) * 2)))
const runner = {
  load: vi.fn(async () => {}),
  run: vi.fn(async (_: string, inputs: string[]) => inputs.map((input) => plays(input))),
  stop: vi.fn(),
  close: vi.fn(),
}

type Sent = { version: number; language: string; code: string; passed: boolean[] }
const sent: Sent[] = []
let serverSays: (body: Sent) => Response
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

beforeEach(() => {
  sessionStorage.clear()
  // biome-ignore lint/suspicious/noDocumentCookie: A write waits for the cookie of the server.
  document.cookie = 'csrftoken=made-up'
  sent.length = 0
  serverSays = ({ version }) => json({ version: version + 1 })
  plays.mockImplementation((input) => result(String(Number(input) * 2)))
  vi.clearAllMocks()
  vi.stubGlobal('fetch', async (request: Request) => {
    if (request.url.endsWith('/hidden-tests')) return json(HIDDEN)
    if (request.method === 'GET') return json({})
    const body = await request.json()
    sent.push(body)
    return serverSays(body)
  })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const moved = vi.fn()
const desk = (change: Partial<Task> = {}) =>
  new Desk('b1a0', { ...TASK, ...change }, moved, () => runner as unknown as Runs)
const other = (task: Partial<Task>) =>
  json(madeUp({ type: 'coding', task: { ...TASK, ...task } }), 409)

test.each([
  ['2\n', '2', true],
  ['2  \n\n', '2', true],
  ['1 2', '1  2', false],
  [' 2', '2', false],
  ['', '', true],
])('the output %j for %j is right: %s', (printed, right, expected) => {
  expect(sameOutput(printed, right)).toBe(expected)
})

test('a program that ends badly is never right, also with the right output', () => {
  const [one] = TASK.tests
  if (!one) throw new Error()
  expect(isRight(result('2'), one)).toBe(true)
  for (const why of ['error', 'time', 'output', 'memory', 'deep', 'crash'] as const) {
    expect(isRight(result('2', why), one)).toBe(false)
  }
  expect(isRight(result('2', 'end', 1), one)).toBe(false)
  expect(isRight(undefined, one)).toBe(false)
})

test('a run of the visible tests is saved with its code', async () => {
  plays.mockImplementation((input) => result(input === '1' ? '2' : '5'))
  const one = desk()
  one.write('print(2)')
  await one.runTests()
  expect(sent).toEqual([
    { version: 3, language: 'python', code: 'print(2)', passed: [true, false] },
  ])
  expect(one.state).toMatchObject({ saved: 'yes', running: '', shown: { passed: [true, false] } })
})

test('fewer results than tests: the rest did not pass', async () => {
  runner.run.mockResolvedValueOnce([result('', 'compile')])
  const one = desk()
  await one.runTests()
  expect(sent[0]?.passed).toEqual([false, false])
})

test.each(['stopped', 'start'] as const)('%s says nothing about the code', async (why) => {
  runner.run.mockResolvedValueOnce([result('2'), result('', why)])
  const one = desk()
  await one.runTests()
  expect(one.state.shown).toBeNull()
  expect(sent[0]?.passed).toEqual([])
})

test('a change of the code takes the results away', async () => {
  const one = desk()
  await one.runTests()
  one.write('print(3)')
  await one.save()
  expect(sent.map(({ passed }) => passed.length)).toEqual([2, 0])
})

test('results for old code do not count', async () => {
  const one = desk()
  runner.run.mockImplementationOnce(async () => {
    one.write('print(4)')
    return [result('2'), result('4')]
  })
  await one.runTests()
  expect(sent[0]).toMatchObject({ code: 'print(4)', passed: [] })
})

test('saves every 5 seconds, and only when something changed', async () => {
  vi.useFakeTimers()
  const one = desk()
  const close = one.open()
  await vi.advanceTimersByTimeAsync(11_000)
  expect(sent).toHaveLength(0)
  one.write('a = 1')
  one.write('a = 12')
  await vi.advanceTimersByTimeAsync(5_000)
  expect(sent.map(({ code }) => code)).toEqual(['a = 12'])
  await vi.advanceTimersByTimeAsync(11_000)
  expect(sent).toHaveLength(1)
  close()
  expect(runner.close).toHaveBeenCalled()
})

test('a failed save is tried again', async () => {
  vi.useFakeTimers()
  const one = desk()
  const close = one.open()
  serverSays = () => json({ code: 'broken' }, 500)
  one.write('a = 1')
  await vi.advanceTimersByTimeAsync(5_000)
  expect(one.state.saved).toBe('failed')
  serverSays = () => json({ version: 4 })
  await vi.advanceTimersByTimeAsync(5_000)
  expect(one.state.saved).toBe('yes')
  close()
})

test('newer code from another window is never written over without a choice', async () => {
  serverSays = () => other({ version: 7, codes: { python: 'theirs' } })
  const one = desk()
  one.write('mine')
  expect(await one.save()).toBe(false)
  expect(one.state.saved).toBe('other')
  one.write('mine too')
  expect(await one.save()).toBe(false)
  expect(sent).toHaveLength(1)
  expect(await one.prepare('cost', false)).toBe(false)

  serverSays = ({ version }) => json({ version: version + 1 })
  await one.keepMine()
  expect(sent[1]).toMatchObject({ version: 7, code: 'mine too' })
  expect(one.state.saved).toBe('yes')
})

test('takes the newer code when the person wants it', async () => {
  serverSays = () => other({ version: 7, codes: { python: 'theirs' } })
  const one = desk()
  one.write('mine')
  await one.save()
  one.takeNewer()
  expect([one.code, one.state.saved]).toEqual(['theirs', 'yes'])
  serverSays = ({ version }) => json({ version: version + 1 })
  one.write('theirs and mine')
  await one.save()
  expect(sent[1]?.version).toBe(7)
})

test('a save whose answer got lost is no other window', async () => {
  serverSays = () => other({ version: 4, codes: { python: 'mine' } })
  const one = desk()
  one.write('mine')
  expect(await one.save()).toBe(true)
  expect(one.state.saved).toBe('yes')
})

test('the room looks again when the interview is over', async () => {
  serverSays = () => json(madeUp({ state: 'finishing', task: TASK, turns: [turn(1)] }), 409)
  const one = desk()
  one.write('mine')
  await one.save()
  expect(moved).toHaveBeenCalledOnce()
})

test('a refresh brings back code that is not saved, and the last output', async () => {
  plays.mockImplementation(() => result('7'))
  const one = desk()
  await one.runTests()
  const again = desk({ version: 4, passed: [false, false] })
  expect(again.state.shown).toMatchObject({ results: [{ out: '7' }, { out: '7' }] })
  again.write('not saved')
  const third = desk({ version: 4 })
  expect([third.code, third.state.saved]).toEqual(['not saved', 'no'])
})

test('a newer state of the server wins against the tab', async () => {
  const one = desk()
  one.write('old')
  const again = desk({ version: 9, codes: { python: 'new' }, passed: [true, false] })
  expect(again.code).toBe('new')
  expect(again.state.shown).toEqual({ by: 'tests', passed: [true, false], results: [] })
})

// Before an answer

test.each([
  ['understand', []],
  ['approach', []],
  ['cost', []],
  ['code', [true, true]],
  ['test', [true, true, true]],
])('an answer in the phase %s brings the results %j', async (phase, passed) => {
  const one = desk()
  one.write('print(2)')
  expect(await one.prepare(phase, false)).toBe(true)
  expect(sent.map((one) => one.passed)).toEqual([passed])
  expect(one.state.isPreparing).toBe(false)
})

test('the page never says what the hidden tests found', async () => {
  plays.mockImplementation((input) => result(input === '3' ? '5' : String(Number(input) * 2)))
  const one = desk()
  await one.prepare('test', false)
  expect(sent[0]?.passed).toEqual([true, true, false])
  expect(one.state.shown).toMatchObject({ passed: [true, true] })
})

test('visible tests that ran already do not run again', async () => {
  const one = desk()
  await one.runTests()
  await one.prepare('code', false)
  expect(runner.run).toHaveBeenCalledOnce()
  expect(sent).toHaveLength(1)
})

test('a skip and the starter run nothing', async () => {
  const one = desk()
  expect(await one.prepare('test', true)).toBe(true)
  const start = desk({ codes: { python: '# p' } })
  expect(await start.prepare('test', false)).toBe(true)
  const none = desk({ language: '', codes: {} })
  expect(await none.prepare('test', false)).toBe(true)
  expect(runner.run).not.toHaveBeenCalled()
  expect(sent.every(({ passed }) => passed.length === 0)).toBe(true)
})

test('the person does not have to wait for the tests', async () => {
  let end: (results: Result[]) => void = () => {}
  runner.run.mockReturnValueOnce(
    new Promise((resolve) => {
      end = resolve
    }),
  )
  const one = desk()
  one.write('while True: pass')
  const goes = one.prepare('code', false)
  await vi.waitFor(() => expect(runner.run).toHaveBeenCalled())
  one.sendWithoutTests()
  expect(await goes).toBe(true)
  expect(runner.stop).toHaveBeenCalled()
  expect(sent).toEqual([{ version: 3, language: 'python', code: 'while True: pass', passed: [] }])
  end([result('', 'stopped')])
  await vi.waitFor(() => expect(one.state.running).toBe(''))
  expect(one.state.shown).toBeNull()
})

test('an answer goes also when the compiler does not load', async () => {
  runner.load.mockRejectedValue(new Error('no network'))
  const one = desk()
  one.write('print(2)')
  expect(await one.prepare('code', false)).toBe(true)
  expect(one.state.isBroken).toBe(true)
  expect(sent[0]?.passed).toEqual([])
  runner.load.mockResolvedValue()
})

test('code that is too long is not sent, and the answer waits', async () => {
  const one = desk()
  one.write('x'.repeat(6_001))
  expect(one.state.saved).toBe('long')
  expect(await one.prepare('cost', false)).toBe(false)
  expect(sent).toHaveLength(0)
  one.write('x')
  expect(await one.prepare('cost', false)).toBe(true)
})

test('another language has its own code', async () => {
  const one = desk()
  one.write('print(5)')
  one.choose('cpp')
  expect(one.code).toBe('// c')
  one.write('int main() {}')
  one.choose('python')
  expect(one.code).toBe('print(5)')
  await one.save()
  expect(sent.at(-1)).toMatchObject({ language: 'python', code: 'print(5)' })
})
