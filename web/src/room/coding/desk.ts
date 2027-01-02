import { LIMIT, type Result, Runner, TEST_LIMIT } from '../../run/runner'
import type { Language } from '../../run/tools'
import { hiddenTests, saveCode, type Task, type Test } from './calls'

/** What the page shows below the editor. */
export type Shown =
  | { by: 'input'; result: Result }
  /** Without `results` after a visit from another browser: the server knows only who passed. */
  | { by: 'tests'; passed: boolean[]; results: Result[] }

export type DeskState = {
  language: Language | ''
  codes: Partial<Record<Language, string>>
  /** `other`: another window saved a newer state. `long`: the server takes no such text. */
  saved: 'yes' | 'no' | 'failed' | 'other' | 'long'
  /** The compiler comes: the part of its files that is here, from 0 to 1. */
  loading: number | null
  /** The compiler did not come. The next run tries it again. */
  isBroken: boolean
  running: '' | 'input' | 'tests'
  /** An answer waits for its tests. */
  isPreparing: boolean
  shown: Shown | null
}

const SAVE_EVERY_MS = 5_000
export const MOST_CHARACTERS = 6_000
/** The storage of a tab is small, and nobody reads more after a refresh. */
const MOST_KEPT = 4_000

const keyOf = (interview: string) => `dvara-code-${interview}`

/** Spaces at the end of a line and empty lines at the end do not count. */
export function sameOutput(printed: string, right: string): boolean {
  const lines = (text: string) =>
    text
      .trimEnd()
      .split('\n')
      .map((line) => line.trimEnd())
      .join('\n')
  return lines(printed) === lines(right)
}

export const isRight = (result: Result | undefined, test: Test) =>
  result?.why === 'end' && result.code === 0 && sameOutput(result.out, test.output)

/** The report has the code now. */
export function forget(interview: string) {
  try {
    sessionStorage.removeItem(keyOf(interview))
  } catch {}
}

/** The part of a runner that the desk needs. */
export type Runs = Pick<Runner, 'load' | 'run' | 'stop' | 'close'>

/**
 * The code of one interview. It saves the code, loads the compiler and runs the tests.
 * The server has the truth, and its version number keeps an old window from writing over a newer
 * state. The tab also keeps the newest text, so a refresh loses nothing.
 */
export class Desk {
  state: DeskState
  private version: number
  /** The results for exactly this code. Empty: it did not run. */
  private passed: boolean[]
  private hasNewResults = false
  private newer: Task | undefined
  private runner: Runs | undefined
  private timer: ReturnType<typeof setInterval> | undefined
  private last: Promise<unknown> = Promise.resolve()
  private letGo: () => void = () => {}
  private readonly listeners = new Set<() => void>()

  constructor(
    private readonly interview: string,
    readonly task: Task,
    /** The interview is over, or it went on somewhere else. */
    private readonly onMoved: () => void,
    private readonly runnerOf: (language: Language) => Runs = (language) => new Runner(language),
  ) {
    this.version = task.version
    this.passed = task.passed
    this.state = {
      language: task.language,
      codes: task.codes,
      saved: 'yes',
      loading: null,
      isBroken: false,
      running: '',
      isPreparing: false,
      shown: task.passed.length > 0 ? { by: 'tests', passed: task.passed, results: [] } : null,
    }
    const kept = this.kept()
    if (kept?.version === task.version) {
      this.passed = kept.passed
      this.state = { ...this.state, ...kept.state }
      if (this.code !== (task.codes[this.language] ?? '') || this.language !== task.language) {
        this.state.saved = 'no'
      }
    }
  }

  // For React

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }
  readonly look = () => this.state

  private set(change: Partial<DeskState>) {
    this.state = { ...this.state, ...change }
    for (const listener of this.listeners) listener()
  }

  /** Call it when the room opens. It gives the way to close. */
  open(): () => void {
    this.timer = setInterval(() => {
      if (this.state.saved !== 'yes' && !this.state.isPreparing && !this.newer) this.save()
    }, SAVE_EVERY_MS)
    if (this.state.language) this.load()
    return () => {
      clearInterval(this.timer)
      this.letGo()
      this.runner?.close()
      this.runner = undefined
      if (this.state.saved === 'no') this.save()
    }
  }

  // The code

  private get language(): Language {
    return this.state.language || 'python'
  }

  get code(): string {
    return this.state.codes[this.language] ?? this.task.starters[this.language] ?? ''
  }

  choose(language: Language) {
    if (language === this.state.language) return
    this.runner?.close()
    this.runner = undefined
    this.passed = []
    const code = this.state.codes[language] ?? this.task.starters[language] ?? ''
    const codes = { ...this.state.codes, [language]: code }
    this.set({ language, codes, saved: 'no', shown: null, running: '', loading: null })
    this.keep()
    this.load()
  }

  write(code: string) {
    if (code === this.code) return
    this.passed = []
    const saved = [...code].length > MOST_CHARACTERS ? 'long' : this.newer ? 'other' : 'no'
    this.set({ codes: { ...this.state.codes, [this.language]: code }, saved })
    this.keep()
  }

  // Saving

  /** One save after the other. True: the server has this code and these results. */
  save(): Promise<boolean> {
    const next = this.last.then(() => this.saveNow())
    this.last = next
    return next
  }

  private async saveNow(): Promise<boolean> {
    const { language } = this.state
    if (!language) return true
    if (this.newer) return false
    const { code, passed } = this
    if ([...code].length > MOST_CHARACTERS) return false
    let answer: Awaited<ReturnType<typeof saveCode>>
    try {
      answer = await saveCode(this.interview, { version: this.version, language, code, passed })
    } catch {
      this.set({ saved: 'failed' })
      return false
    }
    if (typeof answer === 'number') return this.hasSaved(answer, language, code)
    const { task } = answer
    if (!task || task.version === this.version) {
      this.onMoved()
      return false
    }
    // The answer of the last save got lost on its way here.
    if (task.language === language && task.codes[language] === code) {
      return this.hasSaved(task.version, language, code)
    }
    this.newer = task
    this.set({ saved: 'other' })
    return false
  }

  private hasSaved(version: number, language: Language, code: string) {
    this.version = version
    const isSame = this.state.language === language && this.code === code
    if (isSame) {
      this.hasNewResults = false
      this.set({ saved: 'yes' })
    }
    this.keep()
    return isSame
  }

  /** Two windows wrote. The person decides which code stays. */
  takeNewer() {
    const { newer } = this
    if (!newer) return
    this.newer = undefined
    this.version = newer.version
    this.passed = newer.passed
    if (newer.language !== this.state.language) {
      this.runner?.close()
      this.runner = undefined
    }
    this.set({ language: newer.language, codes: newer.codes, saved: 'yes', shown: null })
    this.keep()
    this.load()
  }

  keepMine() {
    if (!this.newer) return
    this.version = this.newer.version
    this.newer = undefined
    this.set({ saved: 'no' })
    return this.save()
  }

  private keep() {
    const { language, codes } = this.state
    const short = (result: Result): Result => ({
      ...result,
      out: result.out.slice(0, MOST_KEPT),
      err: result.err.slice(0, MOST_KEPT),
    })
    let { shown } = this.state
    if (shown?.by === 'input') shown = { ...shown, result: short(shown.result) }
    if (shown?.by === 'tests') shown = { ...shown, results: shown.results.map(short) }
    const { version, passed } = this
    try {
      const kept: Kept = { version, passed, state: { language, codes, shown } }
      sessionStorage.setItem(keyOf(this.interview), JSON.stringify(kept))
    } catch {}
  }

  private kept(): Kept | null {
    try {
      return JSON.parse(sessionStorage.getItem(keyOf(this.interview)) ?? 'null')
    } catch {
      return null
    }
  }

  // Running

  /** The compiler comes when its language is chosen, so the first run does not wait for it. */
  private load() {
    const { language } = this.state
    if (!language) return
    this.runner ??= this.runnerOf(language)
    const { runner } = this
    const isOld = () => runner !== this.runner
    this.set({ loading: 0, isBroken: false })
    return runner
      .load((part) => isOld() || this.set({ loading: part }))
      .then(
        () => isOld() || this.set({ loading: null }),
        () => isOld() || this.set({ loading: null, isBroken: true }),
      )
  }

  private async run(inputs: string[], by: 'input' | 'tests', limit: number): Promise<Result[]> {
    this.set({ running: by, shown: null })
    try {
      await this.load()
      if (!this.runner || this.state.isBroken) return []
      return await this.runner.run(this.code, inputs, limit)
    } catch {
      this.set({ isBroken: true })
      return []
    } finally {
      this.set({ running: '' })
    }
  }

  async runInput(input: string) {
    if (this.state.running) return
    const [result] = await this.run([input], 'input', LIMIT)
    if (result) this.set({ shown: { by: 'input', result } })
    this.keep()
  }

  stop() {
    this.runner?.stop()
  }

  /** Runs the visible tests and saves who passed. */
  async runTests() {
    if (this.state.running) return
    await this.test([])
    await this.save()
  }

  private async test(hidden: Test[]) {
    const { code } = this
    const { language } = this.state
    const tests = [...this.task.tests, ...hidden]
    const inputs = tests.map(({ input }) => input)
    const results = await this.run(inputs, 'tests', TEST_LIMIT)
    // The person wrote on, or stopped it. Then the results say nothing about this code.
    const isOld = code !== this.code || language !== this.state.language
    const isStopped = results.some(({ why }) => why === 'stopped' || why === 'start')
    if (results.length === 0 || isOld || isStopped) return
    const passed = tests.map((test, place) => isRight(results[place], test))
    const count = this.task.tests.length
    this.passed = passed
    this.hasNewResults = true
    this.set({
      // The room says nothing about the hidden tests. The report does.
      shown: { by: 'tests', passed: passed.slice(0, count), results: results.slice(0, count) },
    })
    this.keep()
  }

  /** Before an answer: the server gets the newest code, with the results that its phase needs.
   * False: the answer must wait, and the page says why. */
  async prepare(phase: string, isSkip: boolean): Promise<boolean> {
    const { language } = this.state
    if (!language) return true
    if (isSkip) {
      await this.save()
      return true
    }
    this.set({ isPreparing: true })
    try {
      const isOwn = this.code.trim() !== '' && this.code !== this.task.starters[language]
      if (isOwn && (phase === 'code' || phase === 'test')) {
        const given = new Promise<void>((resolve) => {
          this.letGo = resolve
        })
        await Promise.race([this.testFor(phase), given])
      }
      if (this.state.saved === 'yes' && !this.hasNewResults) return true
      return await this.save()
    } finally {
      this.letGo = () => {}
      this.set({ isPreparing: false })
    }
  }

  private async testFor(phase: 'code' | 'test') {
    if (this.state.running) this.stop()
    while (this.state.running) await new Promise((resolve) => setTimeout(resolve, 50))
    if (phase === 'code' && this.passed.length > 0) return
    await this.test(phase === 'test' ? await hiddenTests(this.interview).catch(() => []) : [])
  }

  /** The person does not want to wait for the tests of an answer. */
  sendWithoutTests() {
    this.stop()
    this.letGo()
  }
}

type Kept = {
  version: number
  passed: boolean[]
  state: Pick<DeskState, 'language' | 'codes' | 'shown'>
}
