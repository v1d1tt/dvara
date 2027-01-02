import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import * as layout from '../Layout.css'
import { Button } from '../ui/Button'
import { Wrong } from '../ui/Loaded'
import { PageTitle, Sheet } from '../ui/Page'
import * as page from '../ui/Page.css'
import { openMouth, type useVoiceChoice } from '../voice/choice'
import { Setup } from '../voice/Setup'
import type { Interview } from './calls'
import type { RoomNow, SendToRoom } from './machine'
import * as css from './Room.css'
import { Ways } from './Ways'

/** The pages around the questions: before the first one, and when the room does not open. */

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

export function Plain({
  isVisitor = false,
  children,
}: {
  isVisitor?: boolean
  children: ReactNode
}) {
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

const names: Record<Interview['type'], string> = {
  concepts: 'Concepts interview',
  cv: 'CV and project interview',
  behavioural: 'Behavioural interview',
}

export function Before({ now, send, interview, choice }: BeforeProps) {
  const { skills, minutes, type } = interview
  const isStarting = now.context.step.do === 'start' && now.matches({ interview: 'sending' })
  const isWriting = type !== 'concepts' && (isStarting || interview.is_preparing)
  const count = skills.length === 1 ? 'One question' : `${skills.length} questions`
  const isOffline = now.matches({ interview: 'offline' })
  const needsMicrophone = choice.isOn && !now.matches({ voice: { on: 'waiting' } })
  return (
    <Plain>
      <PageTitle note={`${count}, at most ${minutes} minutes. ${topics(skills)}.`}>
        {names[type]}
      </PageTitle>
      <Sheet title="How it works">
        <ul className={page.list}>
          <li>The interviewer asks again about what you said.</li>
          {type !== 'concepts' && (
            <li>
              The questions are about your own work. They are written from your facts when you press
              'Start', and they do not change after that.
            </li>
          )}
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
        <p role="status">
          {isWriting &&
            'Your questions are being written. This takes about 15 seconds. You can leave this page and come back.'}
        </p>
        <Wrong error={now.context.error} />
      </Setup>
    </Plain>
  )
}

const topics = (skills: string[]) => [...new Set(skills)].join(', ')
