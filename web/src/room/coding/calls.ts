import { api, dataOf, problemOf } from '../../api/client'
import type { components } from '../../api/schema'
import type { Interview } from '../calls'

export type Task = components['schemas']['TaskOut']
export type Test = components['schemas']['TestOut']
type Code = components['schemas']['CodeIn']

/** The new version, or the interview as it is now when this state was too old. */
export async function saveCode(interview: string, body: Code): Promise<number | Interview> {
  const params = { path: { interview } }
  const call = api.PUT('/api/interviews/{interview}/code', { params, body })
  const { data, error, response } = await call
  if (data) return data.version
  if (response.status === 409 && typeof error === 'object' && error && 'turns' in error) {
    return error as Interview
  }
  throw problemOf(response.status, error)
}

export const hiddenTests = (interview: string): Promise<Test[]> =>
  dataOf(api.GET('/api/interviews/{interview}/hidden-tests', { params: { path: { interview } } }))
