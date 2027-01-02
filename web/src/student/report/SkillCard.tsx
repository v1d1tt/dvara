import { useRef, useState } from 'react'
import { Disclosure, DisclosurePanel, Heading, Button as Press } from 'react-aria-components'
import { flushSync } from 'react-dom'
import { Button } from '../../ui/Button'
import * as page from '../../ui/Page.css'
import { LinesLink, QuoteLink } from './QuoteLink'
import * as css from './Report.css'
import {
  type Asked,
  calculation,
  hasGap,
  isShown,
  isWrong,
  noScore,
  pointsOf,
  ruleOf,
  type SkillResult,
  testsOf,
  whyNoScore,
} from './report'

type Props = {
  result: SkillResult
  /** The colours of this skill. */
  pair: string
  isFirst: boolean
  /** The writer still works. */
  isWriting: boolean
}

/** One skill with its score, its quotes and, on the other side, what was missing. */
export function SkillCard({ result, pair, isFirst, isWriting }: Props) {
  const { skill, score, no_score, tests } = result
  return (
    <Disclosure defaultExpanded={isFirst} className={`${css.card} ${pair}`}>
      <Heading level={3}>
        <Press slot="trigger" className={css.head}>
          <span className={css.name}>{skill}</span> {score !== null && <Dots score={score} />}
          <span className={css.score}>
            {score !== null ? `${score} of 5` : no_score && noScore[no_score]}
          </span>
        </Press>
      </Heading>
      {tests && (
        <p className={css.tests}>
          {isWrong(tests) && (
            <strong className={page.strong}>Your program is not right yet. </strong>
          )}
          {testsOf(tests)}
        </p>
      )}
      <DisclosurePanel className={css.panel}>
        <div className={css.room}>
          <Sides result={result} isWriting={isWriting} />
        </div>
      </DisclosurePanel>
    </Disclosure>
  )
}

const Dots = ({ score }: { score: number }) => (
  <span className={css.dots} aria-hidden="true">
    {[1, 2, 3, 4, 5].map((one) => (
      <span key={one} className={one <= score ? css.full : css.empty} />
    ))}
  </span>
)

const isStill = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

function Sides({ result, isWriting }: Pick<Props, 'result' | 'isWriting'>) {
  const [isBack, setBack] = useState(false)
  const sheet = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const turns = useRef(false)

  // Only one side is on the page, so the focus can never go to the hidden one.
  async function turn() {
    if (turns.current) return
    turns.current = true
    const move = (from: number, to: number, duration: number, easing: string) =>
      isStill()
        ? undefined
        : sheet.current?.animate(
            [{ transform: `rotateY(${from}deg)` }, { transform: `rotateY(${to}deg)` }],
            { duration, easing },
          ).finished
    await move(0, 90, 320, 'cubic-bezier(0.4, 0, 1, 1)')
    flushSync(() => setBack(!isBack))
    button.current?.focus()
    turns.current = false
    move(-90, 0, 240, 'cubic-bezier(0, 0, 0, 1)')
  }

  const all = result.questions.filter(({ no_score }) => no_score !== 'not_asked')
  if (all.length === 0) {
    return (
      <div className={css.sheet}>
        <p>{whyNoScore.not_asked}</p>
      </div>
    )
  }
  const isComplete = all.flatMap(pointsOf).every(isShown)
  return (
    <div ref={sheet} className={css.sheet}>
      {isBack ? (
        <>
          <div className={css.turn}>
            <h4 className={css.label}>
              {isComplete ? 'You left nothing out' : 'What you left out'}
            </h4>
            <Button look="light" ref={button} onPress={turn}>
              Turn the card back
            </Button>
          </div>
          {all.map((one) => (
            <Missing key={one.position} asked={one} isWriting={isWriting} />
          ))}
          {result.next_step && (
            <div className={`${css.one} ${css.line}`}>
              <h4 className={css.label}>One step for today</h4>
              <p>{result.next_step}</p>
            </div>
          )}
        </>
      ) : (
        <>
          {(result.reason || isWriting) && <p className={css.reason}>{result.reason || WRITING}</p>}
          {calculation(result) && <p>{calculation(result)}</p>}
          {all.map((one) => (
            <Shown key={one.position} asked={one} />
          ))}
          <div className={`${css.turn} ${css.line}`}>
            <p>
              {isComplete
                ? 'You left nothing out.'
                : 'What did you leave out? Think first, then turn the card.'}
            </p>
            <Button look="light" ref={button} onPress={turn}>
              Turn the card
            </Button>
          </div>
        </>
      )}
    </div>
  )
}

const WRITING = 'The explanation is being written.'

/** The front: the question, its number and the words that prove it. */
function Shown({ asked }: { asked: Asked }) {
  const points = pointsOf(asked)
  const shown = points.filter(isShown)
  return (
    <div className={css.one}>
      <h4 className={css.question}>{asked.question}</h4>
      <p>{ruleOf(asked)}</p>
      {asked.hint && <p className={css.small}>You asked for a hint. It takes nothing away.</p>}
      {asked.skipped && asked.basis !== 'no_answer' && (
        <p className={css.small}>You skipped a question here.</p>
      )}
      {points.length > 0 && !asked.no_score && (
        <p className={css.label}>
          What you showed, {shown.length} of {points.length} points
        </p>
      )}
      {shown.length > 0 && (
        <ul className={css.list}>
          {shown.map(({ text, quote, lines, by_tests }) => (
            <li key={text}>
              {quote && <QuoteLink quote={quote} />}
              {lines && <LinesLink lines={lines} />}
              {by_tests && <p>The tests showed it.</p>}
              <p className={css.small}>{text}</p>
            </li>
          ))}
        </ul>
      )}
      {asked.false_claim && (
        <>
          <p className={css.label}>A false claim</p>
          <p>
            <QuoteLink quote={asked.false_claim} />
          </p>
        </>
      )}
    </div>
  )
}

/** The back: the points that are missing, and how a good answer sounds. */
function Missing({ asked, isWriting }: { asked: Asked; isWriting: boolean }) {
  const missing = pointsOf(asked).filter((point) => !isShown(point))
  return (
    <div className={css.one}>
      <h5 className={css.question}>{asked.question}</h5>
      {missing.length > 0 && (
        <ul className={css.list}>
          {missing.map(({ text }) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
      )}
      {(asked.better_answer || isWriting) && (
        <>
          <p className={css.label}>A better answer</p>
          <p>{asked.better_answer || WRITING}</p>
          {hasGap(asked.better_answer) && (
            <p className={css.small}>Only you know what belongs in the square brackets.</p>
          )}
        </>
      )}
    </div>
  )
}
