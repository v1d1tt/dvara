import { api, dataOf, problemOf } from '../api/client'
import type { components } from '../api/schema'

export type Interview = components['schemas']['InterviewOut']
export type Turn = components['schemas']['TurnOut']
export type Answer = components['schemas']['AnswerIn']

/** No question comes any more. Its page shows the report. */
export const isOver = ({ state }: Pick<Interview, 'state'>) =>
  state === 'finishing' || state === 'scored'

/** One call of the room. */
export type Step =
  | { do: 'look' | 'continue' | 'end' }
  /** By voice needs more free units. */
  | { do: 'start'; voice: boolean }
  | { do: 'answer'; body: Answer }
  | { do: 'hint'; turn: number }
  /** Another payer: the own account or the free units. */
  | { do: 'pay'; own: boolean }

/** `fits` is false when the interview was already somewhere else, so the call changed nothing. */
export type Result = { interview: Interview; fits: boolean }

type Call = Promise<{ data?: Interview; error?: unknown; response: Response }>

/** 409 is no problem here: its body is the interview as it is now. */
async function resultOf(call: Call): Promise<Result> {
  const { data, error, response } = await call
  if (data) return { interview: data, fits: true }
  if (response.status === 409 && typeof error === 'object' && error && 'turns' in error) {
    return { interview: error as Interview, fits: false }
  }
  throw problemOf(response.status, error)
}

export async function take(id: string, step: Step, signal: AbortSignal): Promise<Result> {
  const params = { path: { interview: id } }
  switch (step.do) {
    case 'look': {
      const call = api.GET('/api/interviews/{interview}', { params, signal })
      return { interview: await dataOf(call), fits: true }
    }
    case 'start': {
      const byVoice = { ...params, query: { voice: step.voice } }
      return resultOf(api.POST('/api/interviews/{interview}/start', { params: byVoice, signal }))
    }
    case 'continue':
      return resultOf(api.POST('/api/interviews/{interview}/continue', { params, signal }))
    case 'end':
      return resultOf(api.POST('/api/interviews/{interview}/end', { params, signal }))
    case 'pay': {
      const body = { own_account: step.own }
      const call = api.PUT('/api/interviews/{interview}/payer', { params, body, signal })
      const paid = await resultOf(call)
      // An answer that waits for the models goes on at once.
      return paid.interview.can_go_on ? take(id, { do: 'continue' }, signal) : paid
    }
    case 'hint': {
      const body = { turn: step.turn }
      return resultOf(api.POST('/api/interviews/{interview}/hint', { params, body, signal }))
    }
    case 'answer':
      return resultOf(
        api.POST('/api/interviews/{interview}/answers', { params, body: step.body, signal }),
      )
  }
}
