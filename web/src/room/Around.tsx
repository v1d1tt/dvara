import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import * as layout from '../Layout.css'
import { Button } from '../ui/Button'
import { asLink, button } from '../ui/Button.css'
import { Wrong } from '../ui/Loaded'
import { PageTitle, Sheet } from '../ui/Page'
import * as page from '../ui/Page.css'
import { openMouth, type useVoiceChoice } from '../voice/choice'
import { Setup } from '../voice/Setup'
import type { Interview } from './calls'
import type { RoomNow, SendToRoom } from './machine'
import * as css from './Room.css'
import { Transcript } from './Transcript'
import { Ways } from './Ways'

/** The pages around the questions: before the first one, after the last one, and when it does not
 * open. */

type Props = { now: RoomNow; send: SendToRoom }

export function Bar({ isVisitor, children }: { isVisitor: boolean; children?: ReactNode }) {
  return (
    <header className={css.bar}>
      <Link to={isVisitor ? '/' : '/practise'} className={layout.name}>
        Dvara
      </Link>
      {children}
    </header>
  )
}

function Plain({ isVisitor = false, children }: { isVisitor?: boolean; children: ReactNode }) {
  return (
    <div className={css.page}>
      <Bar isVisitor={isVisitor} />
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

type BeforeProps = Props & { interview: Interview; choice: ReturnType<typeof useVoiceChoice> }

export function Before({ now, send, interview, choice }: BeforeProps) {
  const { skills, minutes } = interview
  const count = skills.length === 1 ? 'One question' : `${skills.length} questions`
  const isOffline = now.matches({ interview: 'offline' })
  const needsMicrophone = choice.isOn && !now.matches({ voice: { on: 'waiting' } })
  return (
    <Plain>
      <PageTitle note={`${count}, at most ${minutes} minutes. ${topics(skills)}.`}>
        Concepts interview
      </PageTitle>
      <Sheet title="How it works">
        <ul className={page.list}>
          <li>The interviewer asks again about what you said.</li>
          <li>Nobody tells you during the interview if an answer is right or wrong.</li>
          <li>You can ask for a hint, skip a question or end the interview at any time.</li>
          <li>
            One question uses at most 5 minutes of your time. Then the clock waits. You can close
            this page and go on within 7 days.
          </li>
          {interview.own_account && <li>Your own account at OpenRouter pays for the AI.</li>}
          <li>
            With each answer we save how often and how long you left this tab, how many characters
            you pasted, and when your answer began. In practice nobody else sees this.
          </li>
        </ul>
      </Sheet>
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
              onPress={() => send({ type: isOffline ? 'TRY_AGAIN' : 'START' })}
            >
              {isOffline ? 'Try again' : 'Start'}
            </Button>
          )}
          <Ways now={now} send={send} interview={interview} />
        </div>
        <Wrong error={now.context.error} />
      </Setup>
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
  if (interview.length === 'one') return <AfterTrial interview={interview} />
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

/** The visitor sees what the answers showed, and gets the way to a whole interview. */
function AfterTrial({ interview }: { interview: Interview }) {
  const { points, turns } = interview
  const shown = points.filter((point) => point.explained).length
  return (
    <Plain isVisitor>
      <PageTitle note="A model looked for these points in your answers. It can be wrong.">
        {`You explained ${shown} of ${points.length} points`}
      </PageTitle>
      <Sheet title="The points of this question">
        <ul className={page.rows}>
          {points.map(({ text, explained }) => (
            <li key={text} className={page.row}>
              <span className={page.rowText}>{text}</span>
              <span className={explained ? page.strong : page.small}>
                {explained ? 'Explained' : 'Not explained'}
              </span>
            </li>
          ))}
        </ul>
      </Sheet>
      <Sheet title="Practise a whole interview">
        <p>
          With an account you get 2 free interviews each day, and you choose the topics. This
          question and your answers go away within 24 hours.
        </p>
        <div className={page.actions}>
          <Link to="/sign-in" search={{ next: '/practise' }} className={`${button.main} ${asLink}`}>
            Sign in
          </Link>
        </div>
      </Sheet>
      <div className={css.transcript}>
        <Transcript interview={interview} turns={turns} />
      </div>
    </Plain>
  )
}
