import createClient from 'openapi-fetch'
import type { paths } from './schema'

/** A sleeping server needs about 3 s, and a sleeping database a little more. */
const TIME_LIMIT_MS = 15_000
/** These wait for the models. The server itself stops after 50 s, and a draft after 60 s. A start
 * can write questions first, and a part of the setup looks for facts. */
const LONG_LIMIT_MS = 70_000
const isLong = (url: string) =>
  /\/(answers|continue|draft|start|cv|job|repos)$/.test(new URL(url).pathname)
/** The server stops to listen after 22 s. */
const SPEECH_LIMIT_MS = 25_000
const isSpeech = (url: string) => new URL(url).pathname.endsWith('/speech')

const limitOf = (url: string) =>
  isLong(url) ? LONG_LIMIT_MS : isSpeech(url) ? SPEECH_LIMIT_MS : TIME_LIMIT_MS

/** The routes of the server with their types. A call without an answer ends after the time limit. */
export const api = createClient<paths>({
  baseUrl: window.location.origin,
  fetch: (request) => {
    const limit = AbortSignal.timeout(limitOf(request.url))
    return fetch(request, { signal: AbortSignal.any([request.signal, limit]) })
  },
})

/** The server refuses a write without this value. Another site cannot read it from our cookie. */
export function csrfToken(): string {
  return document.cookie.match(/(?:^|; )(?:__Host-)?csrftoken=([^;]+)/)?.[1] ?? ''
}

api.use({
  async onRequest({ request }) {
    if (request.method === 'GET') return
    // The cookie ends after a year, or somebody deletes it while the page is open.
    if (!csrfToken()) await api.GET('/api/sign-in')
    // Safari shows a new cookie to the page some milliseconds after the answer. A candidate writes
    // with the first call of a first visit, so this happens to real people.
    for (let tries = 0; !csrfToken() && tries < 40; tries++) {
      await new Promise((seen) => setTimeout(seen, 25))
    }
    request.headers.set('X-CSRFToken', csrfToken())
    return request
  },
})

/** An answer of the server that is not a success. `code` chooses the words, see words.ts. */
export class Problem extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly fields: string[] = [],
    /** For 429: so long the caller must wait. */
    readonly seconds = 0,
  ) {
    super(`The server answered ${status} ${code}`)
  }
}

type Call<T> = Promise<{ data?: T; error?: unknown; response: Response }>

/** Gives the data of an answer, or throws, so that TanStack Query knows about it. */
export async function dataOf<T>(call: Call<T>): Promise<T> {
  const { data, error, response } = await call
  if (!response.ok) throw problemOf(response.status, error)
  if (data === undefined) throw new Problem(response.status, 'empty')
  return data
}

/** For a call whose success has no data. */
export async function done(call: Call<unknown>): Promise<void> {
  const { error, response } = await call
  if (!response.ok) throw problemOf(response.status, error)
}

export function problemOf(status: number, body: unknown): Problem {
  const { code, fields, seconds } = (typeof body === 'object' && body !== null ? body : {}) as {
    code?: string
    fields?: string[]
    seconds?: number
  }
  return new Problem(status, code ?? '', fields, seconds)
}
