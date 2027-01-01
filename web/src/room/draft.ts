import type { components } from '../api/schema'
import type { Interview } from './calls'
import type { Piece } from './speech'

type Signals = components['schemas']['Signals']

/** What the person typed for the open question and did not send yet, with the signals of the turn.
 * It lives in this tab of the browser, so a refresh loses nothing. */
export type Draft = {
  turn: number
  text: string
  openedAt: number
  /** The tab is in the background since then. */
  awaySince: number | null
  /** The number of the last spoken piece whose words are in the text. */
  pieces: number
} & Signals

const keyOf = (interview: string) => `dvara-draft-${interview}`

export const newDraft = (turn: number, now: number, text = ''): Draft => ({
  turn,
  text,
  openedAt: now,
  awaySince: null,
  pieces: 0,
  away_times: 0,
  away_seconds: 0,
  pasted_characters: 0,
  first_character_seconds: null,
})

export function loadDraft(interview: string): Draft | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(keyOf(interview)) ?? 'null')
    return typeof saved?.text === 'string' && typeof saved.turn === 'number' ? saved : null
  } catch {
    return null
  }
}

/** Without storage, for example when the browser blocks it, the text lives only on the page. */
export function saveDraft(interview: string, draft: Draft | null) {
  try {
    if (draft) sessionStorage.setItem(keyOf(interview), JSON.stringify(draft))
    else sessionStorage.removeItem(keyOf(interview))
  } catch {}
}

const seconds = (from: number, to: number) => Math.max(0, Math.round((to - from) / 1000))

export const typed = (draft: Draft, text: string, now: number): Draft => ({
  ...draft,
  text,
  first_character_seconds:
    draft.first_character_seconds ?? (text ? seconds(draft.openedAt, now) : null),
})

/** Adds the words of new pieces at the end. A piece without a text yet stops the later ones, so the
 * order stays right. What the person changed by hand stays as it is. */
export function heard(draft: Draft, turn: number, pieces: Piece[], now: number): Draft {
  if (draft.turn !== turn) return draft
  let next = draft
  for (const { number, text } of pieces) {
    if (number <= (next.pieces ?? 0)) continue
    if (text === null) break
    const all = [next.text.trimEnd(), text].filter(Boolean).join(' ')
    next = { ...(text ? typed(next, all, now) : next), pieces: number }
  }
  return next
}

export const pasted = (draft: Draft, characters: number): Draft => ({
  ...draft,
  pasted_characters: draft.pasted_characters + characters,
})

export function looked(draft: Draft, isAway: boolean, now: number): Draft {
  if (isAway === (draft.awaySince !== null)) return draft
  if (isAway) return { ...draft, awaySince: now, away_times: draft.away_times + 1 }
  return {
    ...draft,
    awaySince: null,
    away_seconds: draft.away_seconds + seconds(draft.awaySince ?? now, now),
  }
}

// The server refuses larger numbers, and a strange clock must not stop an answer.
const WEEK = 7 * 24 * 60 * 60

export const signalsOf = (draft: Draft): Signals => ({
  away_times: Math.min(draft.away_times, 10_000),
  away_seconds: Math.min(draft.away_seconds, WEEK),
  pasted_characters: Math.min(draft.pasted_characters, 1_000_000),
  first_character_seconds:
    draft.first_character_seconds == null ? null : Math.min(draft.first_character_seconds, WEEK),
})

/**
 * The draft that fits what the server says now.
 * A text goes away only when the server has it. If the interview went on without this text, it
 * moves to the open question.
 */
export function settle(
  draft: Draft | null,
  interview: Interview,
  isSaved: boolean,
  now: number,
): Draft | null {
  const open = interview.turns.at(-1)
  const old = interview.turns.find(({ number }) => number === draft?.turn)
  const isThere = isSaved || (old?.answered && old.answer === draft?.text.trim())
  const text = isThere ? '' : (draft?.text ?? '')
  if (interview.state === 'finishing' || !open) return null
  if (open.answered) return text && draft ? draft : null
  return draft?.turn === open.number && !isSaved ? draft : newDraft(open.number, now, text)
}
