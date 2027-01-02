import { useQueryClient } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import { useMachine } from '@xstate/react'
import { useEffect } from 'react'
import { GoBackLater } from '../account/Gate'
import { Problem } from '../api/client'
import { ReportPage } from '../student/report/ReportPage'
import { useTabVoiceChoice, useVoiceChoice } from '../voice/choice'
import { Before, Closed } from './Around'
import { useDesk } from './coding/useDesk'
import type { Guest } from './guest'
import { room } from './machine'
import { Question } from './Question'
import { useDraft } from './useDraft'

export function RoomPage() {
  const { interview } = getRouteApi('/interviews/$interview').useParams()
  return <Room key={interview} id={interview} />
}

/** Where a caller goes whom the server does not know. A visitor has a cookie for the one question. */
function gateOf(error: unknown): '/sign-in' | '/welcome' | undefined {
  if (!(error instanceof Problem)) return undefined
  if (error.status === 401) return '/sign-in'
  return error.code === 'finish_first' ? '/welcome' : undefined
}

/** `guest` is there for a candidate. */
export function Room({ id, guest }: { id: string; guest?: Guest }) {
  const [now, send] = useMachine(room, { input: { id } })
  const { interview } = now.context
  const [draft, change] = useDraft(id, now.context)
  const desk = useDesk(interview, send)

  // A visitor types and has no settings.
  const ofPerson = useVoiceChoice(!guest && interview !== null && interview.length !== 'one')
  const ofTab = useTabVoiceChoice()
  const choice = guest ? ofTab : ofPerson
  const { voice, onlyIEnd } = choice
  useEffect(() => send({ type: 'CHOOSE', choice: { voice, onlyIEnd } }), [send, voice, onlyIEnd])

  const isOffline = now.matches({ interview: 'offline' })
  useEffect(() => {
    if (!isOffline) return
    const online = () => send({ type: 'TRY_AGAIN' })
    window.addEventListener('online', online)
    return () => window.removeEventListener('online', online)
  }, [isOffline, send])

  // The list on the page 'Practise' is old after a visit here.
  const queries = useQueryClient()
  useEffect(
    () => () => {
      queries.invalidateQueries({ queryKey: ['interviews'], refetchType: 'all' })
      queries.invalidateQueries({ queryKey: ['interview-choices'] })
      queries.invalidateQueries({ queryKey: ['budget'] })
    },
    [queries],
  )

  const { error } = now.context
  if (guest) {
    const isElsewhere = error instanceof Problem && error.status === 401
    if (isElsewhere || now.matches({ interview: 'gone' })) return guest.lost(error)
    if (now.matches({ interview: 'finished' })) return guest.lastPage
  }
  const gate = now.matches({ interview: 'gone' }) && gateOf(error)
  if (gate) return <GoBackLater to={gate} />
  if (now.matches({ interview: 'gone' }) || !interview) return <Closed now={now} send={send} />
  if (now.matches({ interview: 'finished' })) {
    return <ReportPage interview={interview} />
  }
  const open = interview.turns.at(-1)
  if (!open) return <Before {...{ now, send, interview, choice, guest }} />
  return <Question {...{ now, send, interview, open, draft, change, voice, guest, desk }} />
}
