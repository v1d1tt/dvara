import { useEffect, useId, useRef, useState } from 'react'
import {
  Dialog,
  DialogTrigger,
  Heading,
  Modal,
  ModalOverlay,
  Button as Plain,
} from 'react-aria-components'
import { hasNoUnits, wordsFor } from '../api/words'
import { Button } from '../ui/Button'
import { useTitle } from '../ui/Page'
import * as page from '../ui/Page.css'
import { pairOf } from '../ui/pairs'
import { AnswerField, problemWith } from './AnswerField'
import { Bar } from './Around'
import type { Interview, Turn } from './calls'
import { minutes, secondsLeft } from './clock'
import { type Draft, signalsOf } from './draft'
import type { RoomNow, SendToRoom } from './machine'
import * as css from './Room.css'
import { Said, Transcript } from './Transcript'
import { accountProblems, Ways } from './Ways'

type Props = {
  now: RoomNow
  send: SendToRoom
  interview: Interview
  /** The newest question. */
  open: Turn
  draft: Draft | null
  change: (next: (draft: Draft) => Draft) => void
}

/** The stack of cards with the open question, and the buttons below it. */
export function Question({ now, send, interview, open, draft, change }: Props) {
  const { skills } = interview
  const place = `Question ${open.position} of ${skills.length}`
  useTitle(place)
  const id = useId()
  const field = useRef<HTMLTextAreaElement>(null)
  const [wasSent, setSent] = useState(0) // The number of the turn whose answer was not good.
  const left = useSecondsLeft(interview, now.context.heardAt)
  const isListening = now.matches('listening')
  const isStuck = now.matches('failed') || now.matches('offline')

  function answer(text: string | null) {
    if (!draft || !isListening) return
    if (text !== null && problemWith(text)) {
      setSent(open.number)
      field.current?.focus()
      return
    }
    const words = text === null ? { skip: true } : { skip: false, text: text.trim() }
    send({ type: 'ANSWER', body: { turn: open.number, signals: signalsOf(draft), ...words } })
  }

  const thread = interview.turns.filter(({ position }) => position === open.position)
  const before = thread.slice(0, -1)
  return (
    <div className={css.page}>
      <Bar isVisitor={interview.length === 'one'}>
        <span role="timer" className={css.time}>
          {minutes(left)} left
        </span>
        <End isOff={!isListening && !now.matches('failed')} end={() => send({ type: 'END' })} />
      </Bar>
      <main className={css.stack}>
        <Next interview={interview} position={open.position} />
        <section
          className={`${css.card} ${pairOf(skills, open.skill)}`}
          aria-label={`${place}, ${open.skill}`}
        >
          <div className={css.head}>
            <h1 className={css.skill}>{open.skill}</h1>
            <span className={css.place}>{place}</span>
          </div>
          {before.length > 0 && <Before key={`before ${open.number}`} turns={before} />}
          <div key={open.number} className={before.length > 0 ? css.slip : css.ask}>
            <div id={id}>
              {open.bridge && <p className={css.bridge}>{open.bridge}</p>}
              <p className={css.question}>{open.question}</p>
            </div>
            <div role="status">{open.hint && <p className={css.small}>Hint: {open.hint}</p>}</div>
            {open.answered ? (
              <Said turn={open} />
            ) : (
              draft && (
                <AnswerField
                  ref={field}
                  draft={draft}
                  change={change}
                  describedBy={id}
                  isReadOnly={!isListening && !now.matches('offline')}
                  wasSent={wasSent === open.number}
                  send={() => answer(draft.text)}
                />
              )
            )}
          </div>
        </section>
        <Done interview={interview} position={open.position} />
      </main>
      <footer className={css.foot}>
        <div className={css.footRow}>
          <p role="status" className={css.state}>
            {stateLine(now, left)}
          </p>
          {isStuck ? (
            <Button look="main" onPress={() => send({ type: 'TRY_AGAIN' })}>
              Try again
            </Button>
          ) : (
            <>
              <Button
                look="main"
                isPending={!isListening}
                onPress={() => answer(draft?.text ?? '')}
              >
                Send answer
              </Button>
              <Button
                look="light"
                isDisabled={!isListening || open.hint !== ''}
                onPress={() => {
                  field.current?.focus()
                  send({ type: 'HINT', turn: open.number })
                }}
              >
                Hint
              </Button>
              <Button look="light" isDisabled={!isListening} onPress={() => answer(null)}>
                Skip
              </Button>
            </>
          )}
          <Ways now={now} send={send} interview={interview} />
        </div>
      </footer>
    </div>
  )
}

/** One or two sentences that say who has the turn. Never if an answer is good. */
function stateLine(now: RoomNow, left: number): string {
  const { interview, error, wentOn, step } = now.context
  if (now.matches('failed')) {
    if (error) return `Your answer is saved. ${wordsFor(error)}`
    const problem = accountProblems[interview?.own_account_problem ?? '']
    if (problem) return `Your answer is saved. ${problem} How do you want to go on?`
    return 'Your answer is saved, but the interviewer does not answer now. Try again in a minute.'
  }
  if (now.matches('offline')) return `${wordsFor(error)} Your text stays in this tab.`
  if (now.matches('listening')) {
    if (wentOn) return 'The interview went on in another window. Your text is not sent yet.'
    if (hasNoUnits(error)) return `${wordsFor(error)} Your text stays in this tab.`
    if (error) return wordsFor(error)
    return left === 0 ? 'The time is over. Finish this answer.' : 'Your turn. Type your answer.'
  }
  const isReading = interview?.state === 'thinking' || step.do === 'answer'
  return isReading ? 'The interviewer reads your answer.' : 'One moment.'
}

function useSecondsLeft(interview: Interview, heardAt: number): number {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(tick)
  }, [])
  return secondsLeft(interview, heardAt, now)
}

/** The next topics look out above the card. */
function Next({ interview: { skills }, position }: { interview: Interview; position: number }) {
  const next = skills.map((skill, place) => ({ skill, number: place + 1 })).slice(position)
  const more = next.length - 3
  if (next.length === 0) return null
  const shown = next.slice(0, 3).reverse()
  return (
    <ol className={css.tabs} aria-label="Next topics" reversed>
      {shown.map(({ skill, number }) => (
        <li key={number} className={`${css.tab} ${pairOf(skills, skill)}`}>
          {skill}
          {more > 0 && number === position + 3 && ` and ${more} more`}
        </li>
      ))}
    </ol>
  )
}

/** What was said about this main question before. The newest sentence is in view. */
function Before({ turns }: { turns: Turn[] }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight
  }, [])
  return (
    // A box that scrolls needs the focus, so that the keyboard can scroll it.
    // biome-ignore lint/a11y/noNoninteractiveTabindex: see above
    <section ref={box} className={css.before} aria-label="What was said" tabIndex={0}>
      {turns.map((turn) => (
        <div key={turn.number} className={css.pairOfTexts}>
          <p className={css.oldQuestion}>{turn.question}</p>
          <Said turn={turn} />
        </div>
      ))}
    </section>
  )
}

/** The finished questions. The newest one is the name of the button that opens them all. */
function Done({ interview, position }: { interview: Interview; position: number }) {
  const [isOpen, setOpen] = useState(false)
  const { skills, turns } = interview
  const last = skills[position - 2]
  if (!last) return null
  return (
    <>
      <Plain
        className={`${css.done} ${pairOf(skills, last)}`}
        aria-expanded={isOpen}
        onPress={() => setOpen(!isOpen)}
      >
        <svg viewBox="0 0 16 16" width="14" height="19" aria-hidden="true">
          <path
            d="M3 8.5 6.5 12 13 4.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <span className={css.doneName}>{last}, done</span>
        <span>{isOpen ? 'Hide answers' : 'Show answers'}</span>
      </Plain>
      {isOpen && (
        <div className={css.earlier}>
          <Transcript
            interview={interview}
            turns={turns.filter((turn) => turn.position < position)}
          />
        </div>
      )}
    </>
  )
}

function End({ isOff, end }: { isOff: boolean; end: () => void }) {
  return (
    <DialogTrigger>
      <Button look="light" isDisabled={isOff} aria-label="End interview">
        End<span className={css.wide}> interview</span>
      </Button>
      <ModalOverlay className={css.veil} isDismissable>
        <Modal className={css.modal}>
          <Dialog role="alertdialog" className={css.dialog}>
            {({ close }) => (
              <>
                <Heading slot="title" className={css.skill}>
                  End the interview?
                </Heading>
                <p>
                  Your sent answers stay. You cannot go on with this interview after that, and a
                  text that is not sent is lost.
                </p>
                <div className={page.actions}>
                  <Button look="main" autoFocus onPress={close}>
                    Go on
                  </Button>
                  <Button
                    look="light"
                    onPress={() => {
                      close()
                      end()
                    }}
                  >
                    End interview
                  </Button>
                </div>
              </>
            )}
          </Dialog>
        </Modal>
      </ModalOverlay>
    </DialogTrigger>
  )
}
