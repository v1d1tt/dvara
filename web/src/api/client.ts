import createClient from 'openapi-fetch'
import type { paths } from './schema'

/** A sleeping server needs about 3 s, and a sleeping database a little more. */
const TIME_LIMIT_MS = 15_000

/** The routes of the server with their types. A call without an answer ends after the time limit. */
export const api = createClient<paths>({
  baseUrl: window.location.origin,
  fetch: (request) =>
    fetch(request, {
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(TIME_LIMIT_MS)]),
    }),
})

/** Gives the data of an answer, or throws, so that TanStack Query can try again. */
export async function dataOf<T>(call: Promise<{ data?: T; response: Response }>): Promise<T> {
  const { data, response } = await call
  if (data === undefined) throw new Error(`The server answered ${response.status}`)
  return data
}
