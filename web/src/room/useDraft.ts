import { useEffect, useState } from 'react'
import type { Interview } from './calls'
import { type Draft, loadDraft, looked, saveDraft, settle } from './draft'

/** The draft of the open question. It follows what the server says and stays in the tab. */
export function useDraft(id: string, interview: Interview | null, isSaved: boolean) {
  const [draft, setDraft] = useState(() => loadDraft(id))
  const [heard, setHeard] = useState(interview)
  // In the same render as the new question, so nobody sees the old text under it.
  if (interview && interview !== heard) {
    setHeard(interview)
    setDraft(settle(draft, interview, isSaved, Date.now()))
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
