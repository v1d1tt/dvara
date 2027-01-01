import { useEffect, useState } from 'react'
import { type Draft, heard, loadDraft, looked, saveDraft, settle } from './draft'
import type { RoomNow } from './machine'

/** The draft of the open question. It follows what the server says and stays in the tab. */
export function useDraft(id: string, { interview, isSaved, turn, pieces }: RoomNow['context']) {
  const [draft, setDraft] = useState(() => loadDraft(id))
  const [known, setKnown] = useState({ interview, pieces })
  // In the same render as the new question, so nobody sees the old text under it.
  if (interview && (interview !== known.interview || pieces !== known.pieces)) {
    setKnown({ interview, pieces })
    const now = Date.now()
    const next = interview === known.interview ? draft : settle(draft, interview, isSaved, now)
    setDraft(next && heard(next, turn, pieces, now))
  }

  useEffect(() => saveDraft(id, draft), [id, draft])

  useEffect(() => {
    const look = () => {
      const isAway = document.visibilityState === 'hidden'
      const now = Date.now()
      setDraft((draft) => draft && looked(draft, isAway, now))
    }
    document.addEventListener('visibilitychange', look)
    return () => document.removeEventListener('visibilitychange', look)
  }, [])

  const change = (next: (draft: Draft) => Draft) => setDraft((draft) => draft && next(draft))
  return [draft, change] as const
}
