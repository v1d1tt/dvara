import { names } from '../../room/coding/words'
import * as css from './Report.css'
import { placeOfLine, type Spoken, testsOf } from './report'

type Code = NonNullable<Spoken['code']>

/** The code at the moment of an answer. Lines that show a point have the same mark as a sentence. */
export function CodeOfAnswer({ turn, code, place }: { turn: number; code: Code; place: string }) {
  const { marks, tests } = code
  const markOf = (line: number) =>
    marks.find(({ first_line, last_line }) => first_line <= line && line <= last_line)
  return (
    <div className={css.code}>
      <p className={css.small}>
        Your {names[code.language]} code with this answer.{' '}
        {tests ? testsOf(tests) : 'No test ran on it.'}
      </p>
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a box that scrolls needs the focus */}
      <section className={css.lines} aria-label="Your code" tabIndex={0}>
        {code.code.split('\n').map((text, before) => {
          const line = before + 1
          const isMarked = markOf(line) !== undefined
          const starts = marks.filter(({ first_line }) => first_line === line)
          const id = placeOfLine(turn, line)
          const Mark = isMarked ? 'mark' : 'span'
          return (
            <div key={line} className={css.codeLine}>
              <span className={css.lineNumber} aria-hidden="true">
                {line}
              </span>
              <Mark
                id={starts.length > 0 ? id : undefined}
                tabIndex={starts.length > 0 ? -1 : undefined}
                className={`${isMarked ? css.markedLine : css.plainLine} ${place === id ? css.here : ''}`}
              >
                {text || ' '}
                {starts.map(({ point }) => (
                  <span key={point} className={css.spoken}>
                    {` (shows a point: ${point})`}
                  </span>
                ))}
              </Mark>
            </div>
          )
        })}
      </section>
    </div>
  )
}
