import type { ReactNode } from 'react'

/** What the room needs to know about a candidate, and the parts that only a candidate sees. The
 * page of the candidate gives it. */
export type Guest = {
  title: string
  teamName: string
  minutesForAnAnswer: number
  /** The last day of the link. */
  endsAt: string
  /** Before the start: the CV, if the team asks about it. */
  cv: ReactNode
  /** Says no to the interview and deletes everything. */
  sayNo: () => Promise<void>
  /** The way out on the page before the first question. */
  wayOut: ReactNode
  /** In place of the report. */
  lastPage: ReactNode
  /** The server does not give the interview to this browser any more. */
  lost: (error: unknown) => ReactNode
}
