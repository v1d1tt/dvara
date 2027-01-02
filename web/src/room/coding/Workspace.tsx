import { lazy, Suspense, useId, useState } from 'react'
import { Tab, TabList, TabPanel, Tabs } from 'react-aria-components'
import type { Result } from '../../run/runner'
import { bytesOf, type Language } from '../../run/tools'
import { Button } from '../../ui/Button'
import * as page from '../../ui/Page.css'
import type { Turn } from '../calls'
import type { Task, Test } from './calls'
import { type Desk, type DeskState, isRight, type Shown } from './desk'
import { Statement } from './Statement'
import * as css from './Workspace.css'
import { differences, endOf, inShort, names, size } from './words'

const Editor = lazy(() => import('./Editor'))
const LANGUAGES = Object.keys(names) as Language[]

type Props = {
  desk: Desk
  state: DeskState
  open: Turn
  onPaste: (characters: number) => void
}

/** The problem and the code. The phase brings one of them to the front, and both stay open to the
 * person all the time. */
export function Workspace({ desk, state, open, onPaste }: Props) {
  const front = open.phase === 'understand' || open.phase === 'approach' ? 'problem' : 'code'
  const [view, setView] = useState({ front, position: open.position })
  if (view.position !== open.position) setView({ front, position: open.position })
  return (
    <Tabs
      className={css.sheet}
      selectedKey={view.front}
      onSelectionChange={(key) => setView({ ...view, front: key as typeof front })}
    >
      <TabList aria-label="The problem and your code" className={css.tabs}>
        <Tab id="problem" className={css.tab}>
          Problem
        </Tab>
        <Tab id="code" className={css.tab}>
          Code
        </Tab>
      </TabList>
      <TabPanel id="problem" className={css.panel}>
        <Problem task={desk.task} />
      </TabPanel>
      {/* The editor stays, with its cursor and its steps back. */}
      <TabPanel id="code" className={css.panel} shouldForceMount>
        {state.language ? (
          <Code desk={desk} state={state} language={state.language} onPaste={onPaste} />
        ) : (
          <Choice desk={desk} />
        )}
      </TabPanel>
    </Tabs>
  )
}

function Problem({ task }: { task: Task }) {
  return (
    <>
      <h2 className={css.title}>{task.title}</h2>
      <div className={page.prose}>
        <Statement text={task.statement} />
        <p>
          <strong className={page.strong}>Input.</strong> {task.input}
        </p>
        <p>
          <strong className={page.strong}>Output.</strong> {task.output}
        </p>
        <ul className={page.list}>
          {task.limits.map((limit) => (
            <li key={limit}>{limit}</li>
          ))}
        </ul>
      </div>
      <h3 className={css.part}>Visible tests</h3>
      <ol className={css.tests}>
        {task.tests.map((test) => (
          <li key={test.input} className={css.pair}>
            <Text name="Input" text={test.input} />
            <Text name="Right output" text={test.output} />
          </li>
        ))}
      </ol>
    </>
  )
}

/** Nothing large loads before this choice. */
function Choice({ desk }: { desk: Desk }) {
  return (
    <>
      <h2 className={css.title}>Choose your language</h2>
      <p>
        Your code runs here in your browser, and not on our server. The browser keeps the files, so
        the next visit loads nothing. You can change the language later.
      </p>
      <div className={page.actions}>
        {LANGUAGES.map((language) => (
          <Button key={language} look="light" onPress={() => desk.choose(language)}>
            {names[language]}, {bytesOf(language) ? `loads ${size(bytesOf(language))}` : 'no files'}
          </Button>
        ))}
      </div>
    </>
  )
}

type CodeProps = { desk: Desk; state: DeskState; language: Language; onPaste: Props['onPaste'] }

function Code({ desk, state, language, onPaste }: CodeProps) {
  const id = useId()
  const [input, setInput] = useState(desk.task.tests[0]?.input ?? '')
  const isBusy = state.running !== '' || state.isPreparing
  return (
    <>
      <div className={css.tools}>
        <label htmlFor={id} className={css.label}>
          Language
        </label>
        <select
          id={id}
          className={css.select}
          value={language}
          disabled={isBusy}
          onChange={(event) => desk.choose(event.target.value as Language)}
        >
          {LANGUAGES.map((one) => (
            <option key={one} value={one}>
              {names[one]}
            </option>
          ))}
        </select>
        <p role="status" className={css.saved}>
          {savedWords[state.saved]}
        </p>
      </div>
      {state.saved === 'other' && (
        <div className={css.notice}>
          <p role="alert">Another window saved newer code. Which code do you want to go on with?</p>
          <div className={page.actions}>
            <Button look="light" onPress={() => desk.takeNewer()}>
              The newer code
            </Button>
            <Button look="light" onPress={() => desk.keepMine()}>
              The code in this window
            </Button>
          </div>
        </div>
      )}
      <div className={css.editor}>
        <Suspense fallback={<p className={css.wait}>The editor loads.</p>}>
          <Editor
            key={language}
            language={language}
            code={desk.code}
            isReadOnly={state.isPreparing}
            onChange={(code) => desk.write(code)}
            onPaste={onPaste}
            onRun={() => desk.runTests()}
          />
        </Suspense>
      </div>
      <p className={css.small}>
        {inShort[language]}{' '}
        <span className={css.keys}>
          Ctrl or Cmd with Enter runs the visible tests. Escape and then Tab leaves the editor.
        </span>
      </p>
      <div className={page.actions}>
        {isBusy ? (
          <Button
            look="light"
            isDisabled={state.running === '' || state.loading !== null}
            onPress={() => desk.stop()}
          >
            Stop
          </Button>
        ) : (
          <Button look="light" onPress={() => desk.runTests()}>
            Run the visible tests
          </Button>
        )}
        <Loading state={state} language={language} />
      </div>
      <div aria-live="polite" data-testid="output" className={css.result}>
        {state.shown && <Output shown={state.shown} tests={desk.task.tests} />}
      </div>
      <details className={css.more}>
        <summary>Run with your own input</summary>
        <div className={css.own}>
          <label htmlFor={`${id}-input`} className={css.label}>
            Your own input
          </label>
          <textarea
            id={`${id}-input`}
            className={css.input}
            value={input}
            spellCheck={false}
            onChange={(event) => setInput(event.target.value)}
          />
          <div>
            <Button look="light" isDisabled={isBusy} onPress={() => desk.runInput(input)}>
              Run with this input
            </Button>
          </div>
        </div>
      </details>
      <details className={css.more}>
        <summary>What is different in {names[language]} here</summary>
        <ul className={page.list}>
          {differences[language].map((one) => (
            <li key={one}>{one}</li>
          ))}
        </ul>
      </details>
    </>
  )
}

const savedWords: Record<DeskState['saved'], string> = {
  yes: 'Saved.',
  no: 'Not saved yet.',
  failed: 'Not saved. Your code stays in this tab, and we try again.',
  other: '',
  long: 'Not saved. Use at most 6,000 characters.',
}

/** How far the compiler is, or what runs. */
function Loading({ state, language }: { state: DeskState; language: Language }) {
  const { loading, running, isBroken } = state
  const name = names[language]
  if (isBroken) {
    return (
      <p role="alert" className={page.problem}>
        {name} did not load. Check your connection, and run the tests again.
      </p>
    )
  }
  if (loading !== null && loading > 0 && loading < 1) {
    return (
      <p className={css.loading}>
        <label>
          {name} loads, {size(loading * bytesOf(language))} of {size(bytesOf(language))}{' '}
          <progress className={css.progress} value={loading} />
        </label>
      </p>
    )
  }
  if (loading !== null && language !== 'javascript') return <p role="status">{name} starts.</p>
  return <p role="status">{running && 'Your code runs.'}</p>
}

const RUN_SECONDS = 10
const TEST_SECONDS = 5

function Output({ shown, tests }: { shown: Shown; tests: Test[] }) {
  if (shown.by === 'input') {
    return (
      <>
        <p>{endOf(shown.result, RUN_SECONDS)}</p>
        <Printed result={shown.result} />
      </>
    )
  }
  const { passed, results } = shown
  const count = passed.filter(Boolean).length
  const compile = results.find(({ why }) => why === 'compile')
  const firstWrong = passed.indexOf(false)
  return (
    <>
      <p className={page.strong}>
        {compile
          ? endOf(compile, TEST_SECONDS)
          : `${count} of ${passed.length} visible tests passed.`}
      </p>
      {compile ? (
        <Printed result={compile} />
      ) : (
        <ol className={css.tests}>
          {tests.slice(0, passed.length).map((test, place) => (
            <li key={test.input}>
              <details className={css.more} open={place === firstWrong}>
                <summary>
                  Test {place + 1} {passed[place] ? 'passed' : 'did not pass'}
                </summary>
                <div className={css.pair}>
                  <Text name="Input" text={test.input} />
                  <Text name="Right output" text={test.output} />
                </div>
                <OneTest result={results[place]} test={test} />
              </details>
            </li>
          ))}
        </ol>
      )}
    </>
  )
}

function OneTest({ result, test }: { result: Result | undefined; test: Test }) {
  if (!result) return <p className={css.small}>There is no output for this test.</p>
  return (
    <>
      {result.why !== 'end' || result.code !== 0 ? <p>{endOf(result, TEST_SECONDS)}</p> : null}
      {!isRight(result, test) && <Printed result={result} />}
    </>
  )
}

function Printed({ result: { out, err, why } }: { result: Result }) {
  return (
    <div className={css.pair}>
      {why !== 'compile' && <Text name="Your output" text={out} />}
      {err && <Text name="Error output" text={err} />}
    </div>
  )
}

const MOST_SHOWN = 10_000

/** A text of a program, letter by letter. A box that scrolls needs the focus. */
function Text({ name, text }: { name: string; text: string }) {
  const id = useId()
  return (
    <div className={css.box}>
      <p id={id} className={css.label}>
        {name}
        {text.length > MOST_SHOWN && ', the first part'}
      </p>
      {/* biome-ignore-start lint/a11y/noNoninteractiveTabindex: see above */}
      {/* biome-ignore-start lint/a11y/useSemanticElements: a fieldset is for a form */}
      <pre className={css.code} role="group" aria-labelledby={id} tabIndex={0}>
        {text.slice(0, MOST_SHOWN) || '(nothing)'}
      </pre>
      {/* biome-ignore-end lint/a11y/useSemanticElements: see above */}
      {/* biome-ignore-end lint/a11y/noNoninteractiveTabindex: see above */}
    </div>
  )
}
