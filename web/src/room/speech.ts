import type { Interview } from './calls'

/** The spoken pieces of one answer. */
export type Piece = {
  number: number
  /** Null: on its way. Empty: nobody heard a word in it, or it is lost. */
  text: string | null
  /** This page sent it and waits for its text. */
  isSentHere?: boolean
}

/** Adds pieces to the known ones, in the order of their numbers. A text never goes away. */
export function put(known: Piece[], news: Piece[]): Piece[] {
  const all = new Map(known.map((piece) => [piece.number, piece]))
  for (const { number, text, isSentHere } of news) {
    const old = all.get(number)
    all.set(number, {
      ...old,
      number,
      text: text ?? old?.text ?? null,
      ...(isSentHere && { isSentHere }),
    })
  }
  return [...all.values()].sort((one, other) => one.number - other.number)
}

/** What the interviewer has to say now. `key` names it, so that nothing is said twice. */
export function wordsToSay(
  interview: Interview | null,
  spoken: string,
): { key: string; text: string } | null {
  const open = interview?.turns.at(-1)
  if (!open || open.answered) return null
  const question = `question ${open.number}`
  const key = open.hint ? `hint ${open.number}` : question
  if (spoken === key) return null
  const parts = spoken === question ? [] : [open.bridge, open.question]
  const text = [...parts, open.hint].filter(Boolean).join(' ')
  return { key, text }
}
