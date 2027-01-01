import { useQueryClient } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import { useMachine } from '@xstate/react'
import { useEffect } from 'react'
import { GoBackLater } from '../account/Gate'
import { Problem } from '../api/client'
import { After, Before, Closed } from './Around'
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

function Room({ id }: { id: string }) {
  const [now, send] = useMachine(room, { input: { id } })
  const { interview, isSaved } = now.context
  const [draft, change] = useDraft(id, interview, isSaved)

  const isOffline = now.matches('offline')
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

  const gate = now.matches('gone') && gateOf(now.context.error)
  if (gate) return <GoBackLater to={gate} />
  if (now.matches('gone') || !interview) return <Closed now={now} send={send} />
  if (now.matches('finished')) return <After interview={interview} />
  const open = interview.turns.at(-1)
  if (!open) return <Before now={now} send={send} interview={interview} />
  return <Question {...{ now, send, interview, open, draft, change }} />
}
