import { filesOf, type Language } from './tools'

/** Runs code in the locked frame (ADR 0007). One frame for one language: a compiler needs much
 * memory, and the other one goes with its frame. */

export type Why =
  | 'end'
  | 'error'
  | 'compile'
  | 'time'
  | 'output'
  | 'memory'
  | 'deep'
  | 'crash'
  | 'stopped'
  | 'start'

export interface Result {
  why: Why
  code: number
  /** The line of the error, or 0. */
  line: number
  kind: string
  out: string
  err: string
}

const WHYS = [
  'end',
  'error',
  'compile',
  'time',
  'output',
  'memory',
  'deep',
  'crash',
  'stopped',
  'start',
]
const MOST = 1_100_000 // A little more than the frame lets through.

export const LIMIT = 10_000 // ms, for a run of the person
export const TEST_LIMIT = 5_000 // ms, for each test

// The compiler has 45 s in the frame, and it starts again after that.
const SILENCE = 100_000
const SILENCE_AFTER_A_RUN = 10_000

// A JavaScript program has no memory limit of its own. In Chrome a full memory ends the process of
// the frame, without a word to the page. So the page asks each second if the frame is there. It
// counts questions and not time, because a hidden tab has slow timers.
const PING = 1_000
const MOST_PINGS = 4

const failed = (why: Why): Result => ({ why, code: -1, line: 0, kind: '', out: '', err: '' })

/** What comes out of the frame is text from a stranger. */
export function checked(value: unknown): Result {
  const one = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>
  if (typeof one.why !== 'string' || !WHYS.includes(one.why)) return failed('crash')
  const text = (part: unknown, most: number) =>
    typeof part === 'string' ? part.slice(0, most) : ''
  const number = (part: unknown) => (Number.isSafeInteger(part) ? (part as number) : 0)
  return {
    why: one.why as Why,
    code: number(one.code),
    line: Math.max(0, number(one.line)),
    kind: text(one.kind, 80),
    out: text(one.out, MOST),
    err: text(one.err, MOST),
  }
}

type Answer = Record<string, unknown>

export class Runner {
  private frame: HTMLIFrameElement | undefined
  private ready: Promise<void> | undefined
  private readonly waiting = new Map<number, (answer: Answer) => void>()
  private next = 1
  private pings = 0
  private pinging: ReturnType<typeof setInterval> | undefined
  private readonly leaving = new AbortController()

  constructor(readonly language: Language) {}

  /** Loads the compiler and starts it. A second call waits for the first one. */
  load(onProgress: (part: number) => void = () => {}): Promise<void> {
    this.ready ??= this.open(onProgress).catch((error) => {
      this.closeFrame()
      throw error
    })
    return this.ready
  }

  /** One result for each input. Fewer, when the rest would only wait again: after a compile error,
   * after a stop, or when a program did not end. */
  async run(
    source: string,
    inputs: string[],
    limit = LIMIT,
    onStep: (step: number) => void = () => {},
  ): Promise<Result[]> {
    await this.load()
    const message = { type: 'run', source, inputs, limit }
    this.startPings()
    const answer = await this.ask(message, [], onStep, limit + SILENCE_AFTER_A_RUN)
    clearInterval(this.pinging)
    if (Array.isArray(answer.results)) return answer.results.slice(0, inputs.length).map(checked)
    this.closeFrame() // It gave no answer. The next run gets a new one.
    return [failed('crash')]
  }

  stop() {
    this.send({ type: 'stop' })
  }

  close() {
    this.leaving.abort()
    this.closeFrame()
  }

  private async open(onProgress: (part: number) => void) {
    const files = await filesOf(this.language, onProgress, this.leaving.signal)
    await this.openFrame()
    const answer = await this.ask({ type: 'load', files }, Object.values(files))
    if (answer.ready !== true) throw new Error('the compiler did not start')
  }

  private openFrame(): Promise<unknown> {
    const frame = document.createElement('iframe')
    frame.setAttribute('sandbox', 'allow-scripts')
    frame.title = 'Your code runs here'
    frame.hidden = true
    frame.src = '/run/frame.html'
    this.frame = frame
    window.addEventListener('message', this.hear)
    const open = this.answerTo(0)
    document.body.append(frame)
    return open
  }

  private startPings() {
    this.pings = 0
    this.pinging = setInterval(() => {
      if (this.pings++ >= MOST_PINGS) this.closeFrame()
      else this.send({ type: 'ping' })
    }, PING)
  }

  private closeFrame() {
    clearInterval(this.pinging)
    window.removeEventListener('message', this.hear)
    this.frame?.remove()
    this.frame = undefined
    this.ready = undefined
    for (const call of [...this.waiting.values()]) call({})
  }

  private readonly hear = ({ source, data }: MessageEvent) => {
    if (!this.frame || source !== this.frame.contentWindow) return
    if (typeof data !== 'object' || data === null) return
    if (data.alive) this.pings = 0
    else this.waiting.get(data.id)?.(data)
  }

  private send(message: object, move: Transferable[] = []) {
    this.frame?.contentWindow?.postMessage({ ...message, language: this.language }, '*', move)
  }

  private ask(
    message: object,
    move: Transferable[],
    onStep: (step: number) => void = () => {},
    silenceOfAStep = SILENCE,
  ) {
    const id = this.next++
    const answer = this.answerTo(id, onStep, silenceOfAStep)
    this.send({ ...message, id }, move)
    return answer
  }

  /** An empty answer: the frame is silent, for example because its memory was full. */
  private answerTo(
    id: number,
    onStep: (step: number) => void = () => {},
    silenceOfAStep = SILENCE,
  ): Promise<Answer> {
    return new Promise((resolve) => {
      let timer: ReturnType<typeof setTimeout> | undefined
      const end = (answer: Answer) => {
        clearTimeout(timer)
        this.waiting.delete(id)
        resolve(answer)
      }
      const wait = (silence: number) => {
        clearTimeout(timer)
        timer = setTimeout(() => end({}), silence)
      }
      this.waiting.set(id, (answer) => {
        if (!Number.isSafeInteger(answer.step)) return end(answer)
        wait(silenceOfAStep)
        onStep(answer.step as number)
      })
      wait(SILENCE)
    })
  }
}
