import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { type Interview, isOver } from '../calls'
import type { SendToRoom } from '../machine'
import { Desk, type DeskState, forget } from './desk'

const nothing = () => () => {}

/** The desk of a coding interview that is open. */
export function useDesk(
  interview: Interview | null,
  send: SendToRoom,
): readonly [Desk, DeskState] | null {
  const isOpen = interview?.state === 'listening' || interview?.state === 'thinking'
  const id = interview?.task && isOpen ? interview.id : undefined
  // biome-ignore lint/correctness/useExhaustiveDependencies: see below
  const desk = useMemo(
    // It reads the first state of the server. After that it has the newest one itself.
    () =>
      id && interview?.task ? new Desk(id, interview.task, () => send({ type: 'LOOK' })) : null,
    [id, send],
  )
  useEffect(() => desk?.open(), [desk])
  const over = interview && isOver(interview) ? interview.id : ''
  useEffect(() => forget(over), [over])
  const state = useSyncExternalStore(desk?.subscribe ?? nothing, desk?.look ?? (() => null))
  return desk && state && [desk, state]
}
