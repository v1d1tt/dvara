import { Link } from '@tanstack/react-router'
import { type ReactNode, useSyncExternalStore } from 'react'
import { hasNoUnits } from '../api/words'
import * as layout from '../Layout.css'
import { momentOf } from '../teams/queries'
import { Button } from '../ui/Button'
import { Wrong } from '../ui/Loaded'
import { PageTitle, Sheet } from '../ui/Page'
import * as page from '../ui/Page.css'
import { openMouth, type VoiceChoice } from '../voice/choice'
import { Setup } from '../voice/Setup'
import type { Interview } from './calls'
import { WIDE } from './coding/wide'
import type { Guest } from './guest'
import type { RoomNow, SendToRoom } from './machine'
import * as css from './Room.css'
import { Ways } from './Ways'

/** The pages around the questions: before the first one, and when the room does not open. */

type Props = { now: RoomNow; send: SendToRoom }
type BarProps = { of?: Pick<Interview, 'mode' | 'opening'>; children?: ReactNode }

/** The name leads to where the person came from. A candidate came from a link and has no other
 * page here. */
export function Bar({ of, children }: BarProps) {
  return (
    <header className={css.bar}>
      {of?.mode === 'candidate' ? (
        <span className={layout.name}>Dvara</span>
      ) : of?.opening ? (
        <Link to="/openings/$opening" params={{ opening: of.opening }} className={layout.name}>
          Dvara
        </Link>
      ) : (
        <Link to={of?.mode === 'trial' ? '/' : '/practise'} className={layout.name}>
          Dvara
        </Link>
      )}
      {children}
    </header>
  )
}

export function Plain({ of, children }: BarProps) {
  return (
    <div className={css.page}>
      <Bar {...(of && { of })} />
      <main className={css.plain}>{children}</main>
    </div>
  )
}

/** Loading, no connection, or an interview that this person does not have. */
export function Closed({ now, send }: Props) {
  const isGone = now.matches({ interview: 'gone' })
  return (
    <Plain>
      <PageTitle>{isGone ? 'This interview does not open' : 'Interview'}</PageTitle>
      <Sheet>
        {now.matches({ interview: 'loading' }) ? (
          <p role="status">Loading. The first answer can take some seconds.</p>
        ) : (
          <Wrong error={now.context.error} />
        )}
        {now.matches({ interview: 'offline' }) && (
          <div>
            <Button look="light" onPress={() => send({ type: 'TRY_AGAIN' })}>
              Try again
            </Button>
          </div>
        )}
        {isGone && (
          <p>
            <Link to="/practise" className={page.link}>
              Go to your interviews
            </Link>
          </p>
        )}
      </Sheet>
    </Plain>
  )
}

type BeforeProps = Props & {
  interview: Interview
  choice: VoiceChoice
  guest?: Guest | undefined
}

export const names: Record<Interview['type'], string> = {
  concepts: 'Concepts interview',
  cv: 'CV and project interview',
  behavioural: 'Behavioural interview',
  guide: 'Test run',
  coding: 'Coding interview',
}

export function Before({ now, send, interview, choice, guest }: BeforeProps) {
  const { skills, minutes, type } = interview
  const isStarting = now.context.step.do === 'start' && now.matches({ interview: 'sending' })
  const isOwnWork = type === 'cv' || type === 'behavioural'
  const isWriting = isOwnWork && (isStarting || interview.is_preparing)
  const count = skills.length === 1 ? 'One question' : `${skills.length} questions`
  const isOffline = now.matches({ interview: 'offline' })
  const needsMicrophone = choice.isOn && !now.matches({ voice: { on: 'waiting' } })
  return (
    <Plain of={interview}>
      <PageTitle note={`${count}, at most ${minutes} minutes. ${topics(skills)}.`}>
        {guest?.title ?? names[type]}
      </PageTitle>
      <Sheet title="How it works">
        <ul className={page.list}>
          <li>The interviewer asks again about what you said.</li>
          {interview.mode === 'test_run' && (
            <li>
              A candidate gets the same questions and rules. This run does not lock the guide, and
              it is not in the list of candidates.
            </li>
          )}
          {type === 'coding' && <AboutCode />}
          {isOwnWork && (
            <li>
              The questions are about your own work. They are written from your facts when you press
              'Start', and they do not change after that.
            </li>
          )}
          <li>Nobody tells you during the interview if an answer is right or wrong.</li>
          <li>You can ask for a hint, skip a question or end the interview at any time.</li>
          {guest ? (
            <li>
              One answer uses at most {guest.minutesForAnAnswer} minutes of your time. Then the
              clock waits. You can close this page and go on with the same link until{' '}
              {momentOf(guest.endsAt)}, also on another device.
            </li>
          ) : (
            <li>
              One question uses at most {type === 'coding' ? 20 : 5} minutes of your time. Then the
              clock waits. You can close this page and go on within 7 days.
            </li>
          )}
          {interview.own_account && !guest && (
            <li>
              {interview.opening ? 'The own account of your team' : 'Your own account'} at
              OpenRouter pays for the AI.
            </li>
          )}
          <li>
            With each answer we save how often and how long you left this tab, how many characters
            you pasted, and when your answer began.
            {type !== 'guide' && ' In practice nobody else sees this.'}
          </li>
        </ul>
      </Sheet>
      {guest?.cv}
      <Setup now={now} send={send} choice={choice} ownAccount={interview.own_account}>
        <div className={page.actions}>
          {needsMicrophone ? (
            <Button
              look="main"
              isPending={now.matches({ voice: 'on' })}
              onPress={() => {
                openMouth(choice.voice)
                send({ type: 'VOICE_ON', choice: {} })
              }}
            >
              {now.context.trouble ? 'Try the microphone again' : 'Turn on the microphone'}
            </Button>
          ) : (
            <Button
              look="main"
              isPending={!now.matches({ interview: 'ready' }) && !isOffline}
              onPress={() =>
                send(isOffline ? { type: 'TRY_AGAIN' } : { type: 'START', voice: choice.isOn })
              }
            >
              {isOffline ? 'Try again' : 'Start'}
            </Button>
          )}
          <Ways now={now} send={send} interview={interview} />
        </div>
        <p role="status">
          {isWriting &&
            'Your questions are being written. This takes about 15 seconds. You can leave this page and come back.'}
        </p>
        <Wrong error={now.context.error} />
        {guest && hasNoUnits(now.context.error) && (
          <p>You lose no time: your link works one day longer.</p>
        )}
      </Setup>
      {guest?.wayOut}
    </Plain>
  )
}

/** What is different when the person writes code. */
function AboutCode() {
  const isWide = useIsWide()
  return (
    <>
      {!isWide && (
        <li role="alert" className={page.strong}>
          This window is too narrow to write code. Open this page on a computer, or make the window
          at least 768 pixels wide, before you press 'Start'.
        </li>
      )}
      <li>
        You get one problem with five steps: understand it, choose an approach, write the code, test
        it, and say what it costs. You write in C++, Python or JavaScript.
      </li>
      <li>Your code runs in your own browser. The interviewer reads it with each answer.</li>
    </>
  )
}

function useIsWide(): boolean {
  return useSyncExternalStore(
    (changed) => {
      const query = window.matchMedia(WIDE)
      query.addEventListener('change', changed)
      return () => query.removeEventListener('change', changed)
    },
    () => window.matchMedia(WIDE).matches,
  )
}

const topics = (skills: string[]) => [...new Set(skills)].join(', ')
