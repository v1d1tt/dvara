import type { Interview } from './calls'

/** The seconds that are left. One question uses at most 5 minutes, then the clock stands still. */
export function secondsLeft(interview: Interview, heardAt: number, now: number): number {
  if (interview.state !== 'listening') return interview.seconds_left
  const since = Math.floor(Math.max(0, now - heardAt) / 1000)
  return Math.max(0, interview.seconds_left - Math.min(since, interview.clock_runs_for))
}

export const minutes = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
