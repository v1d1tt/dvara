import { useMutation } from '@tanstack/react-query'
import { type ReactNode, useEffect, useEffectEvent, useId, useRef, useState } from 'react'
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
import { Wrong } from '../ui/Loaded'
import { useTitle } from '../ui/Page'
import * as page from '../ui/Page.css'
import { pairOf } from '../ui/pairs'
import { openMouth } from '../voice/choice'
import { useLevel } from '../voice/Level'
import { numbers } from '../voice/numbers'
import type { VoiceName } from '../voice/speaker'
import { troubles } from '../voice/words'
import { AnswerField, problemWith } from './AnswerField'
import { Bar } from './Around'
import type { Interview, Turn } from './calls'
import { minutes, secondsLeft } from './clock'
import * as coding from './coding/room.css'
import type { useDesk } from './coding/useDesk'
import { Workspace } from './coding/Workspace'
import { type Draft, pasted, signalsOf } from './draft'
import type { Guest } from './guest'
import type { RoomNow, SendToRoom } from './machine'
import * as css from './Room.css'
import { Said, Transcript } from './Transcript'
import { useKeys } from './useKeys'
import { accountProblems, Ways } from './Ways'

type Props = {
  now: RoomNow
  send: SendToRoom
  interview: Interview
  /** The newest question. */
  open: Turn
  draft: Draft | null
  change: (next: (draft: Draft) => Draft) => void
  voice: VoiceName
  guest?: Guest | undefined
  /** Only in a coding interview. */
  desk: ReturnType<typeof useDesk>
}

/** The stack of cards with the open question, and the buttons below it. */
export function Question(props: Props) {
  const { now, send, interview, open, draft, change, voice, guest, desk } = props
  const { skills } = interview
  const place = `Question ${open.position} of ${skills.length}`
  useTitle(place)
  const id = useId()
  const field = useRef<HTMLTextAreaElement>(null)
  const [wasSent, setSent] = useState(0) // The number of the turn whose answer was not good.
  const left = useSecondsLeft(interview, now.context.heardAt)
  const isListening = now.matches({ interview: 'listening' })
  const turn = turnOf(now)
  const isStuck = now.matches({ interview: 'failed' }) || now.matches({ interview: 'offline' })

  const isPreparing = desk?.[1].isPreparing === true

  async function answer(text: string | null) {
    if (!draft || !isListening || isPreparing) return
    if (text !== null && problemWith(text)) {
      setSent(open.number)
      // In an interview by voice, the space key must stay a key of the room.
      if (turn === 'types') field.current?.focus()
      send({ type: 'GO_ON' })
      return
    }
    // The answer brings the code and its test results with it.
    if (desk && !(await desk[0].prepare(open.phase, text === null))) {
      send({ type: 'GO_ON' })
      return
    }
    const words = text === null ? { skip: true } : { skip: false, text: text.trim() }
    send({ type: 'ANSWER', body: { turn: open.number, signals: signalsOf(draft), ...words } })
  }

  /** The button, and Ctrl with Enter. By voice, the last words need their text first. */
  const end = () => (turn === 'types' ? answer(draft?.text ?? '') : send({ type: 'DONE' }))

  const isComplete = now.matches({ voice: { on: { turn: { finishing: 'complete' } } } })
  const sendSpoken = useEffectEvent(() => answer(draft?.text ?? ''))
  useEffect(() => {
    if (isComplete) sendSpoken()
  }, [isComplete])

  useKeys(now, send)
  const card = useRef<HTMLElement>(null)
  useLevel(card, turn === 'speaks' ? 'interviewer' : turn === 'listens' ? 'person' : null)

  const thread = interview.turns.filter(({ position }) => position === open.position)
  const before = thread.slice(0, -1)
  return (
    <div className={css.page}>
      <Bar of={interview}>
        <span role="timer" className={css.time}>
          {minutes(left)} left
        </span>
        <End
          isOff={!isListening && !now.matches({ interview: 'failed' })}
          end={async () => {
            await desk?.[0].save()
            send({ type: 'END' })
          }}
          guest={guest}
        />
      </Bar>
      <main className={desk ? coding.main : css.stack}>
        <Beside is={desk !== null}>
          <Next interview={interview} position={open.position} />
          <section
            ref={card}
            className={`${css.card} ${pairOf(skills, open.skill)}`}
            aria-label={`${place}, ${open.skill}`}
          >
            {turn === 'speaks' && <div className={css.washFromTop} />}
            {turn === 'listens' && <div className={css.washFromBelow} />}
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
                    isReadOnly={
                      isPreparing || (!isListening && !now.matches({ interview: 'offline' }))
                    }
                    wasSent={wasSent === open.number}
                    send={end}
                    isSpoken={turn !== 'types'}
                    firstOpen={now.context.pieces.find(({ text }) => text === null)?.number}
                  />
                )
              )}
            </div>
          </section>
          <Done interview={interview} position={open.position} />
        </Beside>
        {desk && (
          <Workspace
            desk={desk[0]}
            state={desk[1]}
            open={open}
            onPaste={(characters) => change((old) => pasted(old, characters))}
          />
        )}
      </main>
      <footer className={css.foot}>
        <div className={desk ? coding.footRow : css.footRow}>
          <div className={css.state}>
            <p role="status">
              {isPreparing
                ? 'Your tests run first. Then your answer goes.'
                : deskLine(desk) || stateLine(now, left)}
            </p>
            {turn === 'speaks' && <p>The interviewer speaks.</p>}
          </div>
          {isStuck ? (
            <Button look="main" onPress={() => send({ type: 'TRY_AGAIN' })}>
              Try again
            </Button>
          ) : isPreparing ? (
            <Button look="main" onPress={() => desk?.[0].sendWithoutTests()}>
              Send without the tests
            </Button>
          ) : turn === 'asks' ? (
            <>
              <Button look="main" onPress={() => send({ type: 'SEND_ANYWAY' })}>
                Send without it
              </Button>
              <Button look="light" onPress={() => send({ type: 'GO_ON' })}>
                Go on
              </Button>
            </>
          ) : (
            <>
              <Button look="main" isPending={!isListening || turn === 'finishes'} onPress={end}>
                {turn === 'types' ? 'Send answer' : turn === 'speaks' ? 'Answer now' : 'I am done'}
              </Button>
              <Button
                look="light"
                isDisabled={!isListening || open.hint !== ''}
                onPress={() => {
                  if (turn === 'types') field.current?.focus()
                  send({ type: 'HINT', turn: open.number })
                }}
              >
                Hint
              </Button>
              <Button look="light" isDisabled={!isListening} onPress={() => answer(null)}>
                Skip
              </Button>
              {/* A visitor has one typed question. */}
              {interview.length === 'one' ? null : turn === 'types' ? (
                <Button
                  look="light"
                  isDisabled={!isListening}
                  isPending={now.matches({ voice: { on: 'opening' } })}
                  onPress={() => {
                    openMouth(voice)
                    send({ type: 'VOICE_ON', choice: {} })
                  }}
                >
                  Speak instead
                </Button>
              ) : (
                <Button
                  look="light"
                  onPress={() => {
                    send({ type: 'VOICE_OFF' })
                    field.current?.focus()
                  }}
                >
                  Type instead
                </Button>
              )}
            </>
          )}
          <Ways now={now} send={send} interview={interview} />
        </div>
      </footer>
    </div>
  )
}

/** In a coding interview the cards stand at the left of the code. */
const Beside = ({ is, children }: { is: boolean; children: ReactNode }) =>
  is ? <div className={coding.cards}>{children}</div> : children

/** Why an answer cannot go yet. */
function deskLine(desk: Props['desk']): string {
  switch (desk?.[1].saved) {
    case 'other':
      return 'Choose first which code you want to go on with.'
    case 'long':
      return 'Your code is too long to be saved. Make it shorter before you send an answer.'
    default:
      return ''
  }
}

/** Who does what in an interview by voice. */
type Who = 'types' | 'speaks' | 'listens' | 'finishes' | 'asks' | 'waits'

function turnOf(now: RoomNow): Who {
  const is = (turn: 'speaking' | 'finishing') => now.matches({ voice: { on: { turn } } })
  if (now.matches({ voice: 'off' }) || now.matches({ voice: { on: 'closing' } })) return 'types'
  if (now.matches({ voice: { on: 'opening' } })) return 'types'
  if (now.matches({ voice: { on: 'waiting' } })) return 'waits'
  if (now.matches({ voice: { on: { turn: { finishing: 'asking' } } } })) return 'asks'
  if (is('speaking')) return 'speaks'
  return is('finishing') ? 'finishes' : 'listens'
}

/** One or two sentences that say who has the turn. Never if an answer is good. */
function stateLine(now: RoomNow, left: number): string {
  const { interview, error, wentOn, step } = now.context
  if (now.matches({ interview: 'failed' })) {
    if (error) return `Your answer is saved. ${wordsFor(error)}`
    const problem = accountProblems[interview?.own_account_problem ?? '']
    if (problem) return `Your answer is saved. ${problem} How do you want to go on?`
    return 'Your answer is saved, but the interviewer does not answer now. Try again in a minute.'
  }
  if (now.matches({ interview: 'offline' }))
    return `${wordsFor(error)} Your text stays in this tab.`
  if (now.matches({ interview: 'listening' })) {
    if (wentOn) return 'The interview went on in another window. Your text is not sent yet.'
    if (hasNoUnits(error)) return `${wordsFor(error)} Your text stays in this tab.`
    if (error) return wordsFor(error)
    return lineOfTurn(now, left)
  }
  const isReading = interview?.state === 'thinking' || step.do === 'answer'
  return isReading ? 'The interviewer reads your answer.' : 'One moment.'
}

function lineOfTurn(now: RoomNow, left: number): string {
  const { trouble } = now.context
  switch (turnOf(now)) {
    // The voice itself says this to a person with a screen reader. Both at once are hard to hear.
    case 'speaks':
      return ''
    case 'waits': // For the text of an old piece.
    case 'finishes':
      return 'Your words are on the way.'
    case 'asks':
      return 'One part of your answer has no text yet. Send without it?'
    case 'types':
      if (trouble) return troubles[trouble]
      return left === 0 ? 'The time is over. Finish this answer.' : 'Your turn. Type your answer.'
    default:
      if (now.matches({ voice: { on: { turn: { hearing: 'countdown' } } } })) {
        return `Your answer goes in ${numbers.countdown} seconds. Speak, tap or press a key to go on.`
      }
      return left === 0 ? 'The time is over. Finish this answer.' : 'Your turn. Speak.'
  }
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

type EndProps = { isOff: boolean; end: () => void; guest?: Guest | undefined }

/** A candidate can also say no here, at any time: two presses, and everything is deleted. */
function End({ isOff, end, guest }: EndProps) {
  const no = useMutation({ mutationFn: async () => guest?.sayNo() })
  return (
    <DialogTrigger>
      <Button look="light" isDisabled={isOff && !guest} aria-label="End interview">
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
                  {guest ? `${guest.teamName} keeps your sent answers.` : 'Your sent answers stay.'}{' '}
                  You cannot go on with this interview after that, and a text that is not sent is
                  lost.
                </p>
                {guest && (
                  <p>
                    You can also say no to the interview. Then we delete your name and all your
                    answers at once. Nobody can bring them back.
                  </p>
                )}
                <div className={page.actions}>
                  <Button look="main" autoFocus onPress={close}>
                    Go on
                  </Button>
                  <Button
                    look="light"
                    isDisabled={isOff}
                    onPress={() => {
                      close()
                      end()
                    }}
                  >
                    End interview
                  </Button>
                  {guest && (
                    <Button look="light" isPending={no.isPending} onPress={() => no.mutate()}>
                      Say no and delete all
                    </Button>
                  )}
                </div>
                <Wrong error={no.error} />
              </>
            )}
          </Dialog>
        </Modal>
      </ModalOverlay>
    </DialogTrigger>
  )
}
