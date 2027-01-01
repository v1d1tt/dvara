import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import * as layout from '../Layout.css'
import { Button } from '../ui/Button'
import { Wrong } from '../ui/Loaded'
import { PageTitle, Sheet } from '../ui/Page'
import * as page from '../ui/Page.css'
import type { Interview } from './calls'
import type { RoomNow, SendToRoom } from './machine'
import * as css from './Room.css'
import { Transcript } from './Transcript'

/** The pages around the questions: before the first one, after the last one, and when it does not
 * open. */

type Props = { now: RoomNow; send: SendToRoom }

export function Bar({ children }: { children?: ReactNode }) {
  return (
    <header className={css.bar}>
      <Link to="/practise" className={layout.name}>
        Dvara
      </Link>
      {children}
    </header>
  )
}

function Plain({ children }: { children: ReactNode }) {
  return (
    <div className={css.page}>
      <Bar />
      <main className={css.plain}>{children}</main>
    </div>
  )
}

/** Loading, no connection, or an interview that this person does not have. */
export function Closed({ now, send }: Props) {
  const isGone = now.matches('gone')
  return (
    <Plain>
      <PageTitle>{isGone ? 'This interview does not open' : 'Interview'}</PageTitle>
      <Sheet>
        {now.matches('loading') ? (
          <p role="status">Loading. The first answer can take some seconds.</p>
        ) : (
          <Wrong error={now.context.error} />
        )}
        {now.matches('offline') && (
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

export function Before({ now, send, interview }: Props & { interview: Interview }) {
  const { skills, minutes } = interview
  const count = skills.length === 1 ? 'One question' : `${skills.length} questions`
  const isOffline = now.matches('offline')
  return (
    <Plain>
      <PageTitle note={`${count}, at most ${minutes} minutes. ${topics(skills)}.`}>
        Concepts interview
      </PageTitle>
      <Sheet title="How it works">
        <ul className={page.list}>
          <li>You type your answers. The interviewer asks again about what you said.</li>
          <li>Nobody tells you during the interview if an answer is right or wrong.</li>
          <li>You can ask for a hint, skip a question or end the interview at any time.</li>
          <li>
            One question uses at most 5 minutes of your time. Then the clock waits. You can close
            this page and go on within 7 days.
          </li>
          <li>
            With each answer we save how often and how long you left this tab, how many characters
            you pasted, and when you began to type. In practice nobody else sees this.
          </li>
        </ul>
        <div className={page.actions}>
          <Button
            look="main"
            isPending={!now.matches('ready') && !isOffline}
            onPress={() => send({ type: isOffline ? 'TRY_AGAIN' : 'START' })}
          >
            {isOffline ? 'Try again' : 'Start'}
          </Button>
        </div>
        <Wrong error={now.context.error} />
      </Sheet>
    </Plain>
  )
}

const topics = (skills: string[]) => [...new Set(skills)].join(', ')

const reasons = {
  all_questions: 'You reached the last question.',
  time: 'The time was over.',
  person: 'You ended it.',
  end_date: 'Nobody answered for 7 days, so it ended by itself.',
}

export function After({ interview }: { interview: Interview }) {
  const { end_reason, turns } = interview
  return (
    <Plain>
      <PageTitle note={`${end_reason ? reasons[end_reason] : ''} Dvara writes no report yet.`}>
        The interview is over
      </PageTitle>
      <div className={css.transcript}>
        <Transcript interview={interview} turns={turns} />
      </div>
      <Link to="/practise" className={page.link}>
        Go to your interviews
      </Link>
    </Plain>
  )
}
