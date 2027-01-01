import { useQueryClient } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import { useMachine } from '@xstate/react'
import { useEffect } from 'react'
import { PersonOnly } from '../account/Gate'
import { After, Before, Closed } from './Around'
import { room } from './machine'
import { Question } from './Question'
import { useDraft } from './useDraft'

export function RoomPage() {
  const { interview } = getRouteApi('/interviews/$interview').useParams()
  return (
    <PersonOnly>
      <Room key={interview} id={interview} />
    </PersonOnly>
  )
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
    () => () => void queries.invalidateQueries({ queryKey: ['interviews'], refetchType: 'all' }),
    [queries],
  )

  if (now.matches('gone') || !interview) return <Closed now={now} send={send} />
  if (now.matches('finished')) return <After interview={interview} />
  const open = interview.turns.at(-1)
  if (!open) return <Before now={now} send={send} interview={interview} />
  return <Question {...{ now, send, interview, open, draft, change }} />
}
