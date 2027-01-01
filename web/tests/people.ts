import { type BrowserContext, expect, type Page, test as plain } from '@playwright/test'

const part = () => Math.floor(Math.random() * 65536).toString(16)

/** Each test comes from its own network, as real visitors do. The limits for visitors count by it. */
export const test = plain.extend({
  // biome-ignore lint/correctness/noEmptyPattern: Playwright reads the names here
  extraHTTPHeaders: async ({}, use) => {
    await use({ 'x-vercel-forwarded-for': `2001:db8:${part()}:${part()}::1` })
  },
})

/** Collects everything that a browser complains about, also a block by the policy header. */
export function complaints(page: Page): string[] {
  const found: string[] = []
  page.on('console', (message) => {
    if (['error', 'warning'].includes(message.type())) found.push(message.text())
  })
  page.on('pageerror', (error) => found.push(String(error)))
  return found
}

/** A call of the API with the cookies of this browser. */
export async function call(context: BrowserContext, method: string, path: string, data?: object) {
  await context.request.get('/api/sign-in')
  const cookie = (await context.cookies()).find(({ name }) => name.endsWith('csrftoken'))
  const answer = await context.request.fetch(path, {
    method,
    headers: { 'X-CSRFToken': cookie?.value ?? '' },
    ...(data && { data }),
  })
  expect(answer.ok(), `${method} ${path} gave ${answer.status()}`).toBe(true)
  return answer.status() === 204 ? undefined : answer.json()
}

/** Signs a new person in without GitHub and Google. Without a name it is a newcomer. */
export async function signIn(context: BrowserContext, name?: string): Promise<string> {
  const email = `${crypto.randomUUID()}@example.com`
  await call(context, 'POST', '/api/test-sign-in', { email })
  if (name) await call(context, 'PATCH', '/api/me', { name, is_adult: true, time_zone: 'UTC' })
  return email
}

export const newTeam = async (context: BrowserContext, name: string): Promise<string> =>
  (await call(context, 'POST', '/api/teams', { key: crypto.randomUUID(), name })).id

export const newLink = async (context: BrowserContext, team: string): Promise<string> => {
  const body = { key: crypto.randomUUID() }
  const { token } = await call(context, 'POST', `/api/teams/${team}/member-invites`, body)
  return `/join#${token}`
}
