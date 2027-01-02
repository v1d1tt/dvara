import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import { StatusPage } from './StatusPage'

type Answers = Record<string, () => Response | Promise<Response>>

const json = (body: unknown) => () => Response.json(body)
const good: Answers = {
  '/api/health': json({ version: '37cb70a' }),
  '/api/health/database': json({ answers: true, checked_at: '2026-12-31T10:00:00Z' }),
  '/api/health/models': json([
    { job: 'judge', state: 'backup', checked_at: '2026-12-31T00:30:00Z' },
    { job: 'interviewer', state: 'works', checked_at: null },
    { job: 'listener', state: 'works', checked_at: null },
  ]),
}

function open(answers: Answers) {
  const calls = vi.fn(async (request: Request) => {
    const answer = answers[new URL(request.url).pathname]
    if (!answer) throw new Error(`No answer for ${request.url}`)
    return answer()
  })
  vi.stubGlobal('fetch', calls)
  const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const routeTree = createRootRoute({ component: StatusPage })
  const router = createRouter({ routeTree, history: createMemoryHistory() })
  render(
    <QueryClientProvider client={queries}>
      <RouterProvider router={router as never} />
    </QueryClientProvider>,
  )
  return calls
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it('shows the version of the server and that the database answers', async () => {
  open(good)
  expect(await screen.findByText('Version 37cb70a')).toBeTruthy()
  expect(await screen.findAllByText(/It answers\./)).toHaveLength(2)
})

it('says it when the database is silent, and the server still counts as working', async () => {
  open({
    ...good,
    '/api/health/database': json({ answers: false, checked_at: '2026-12-31T10:00:00Z' }),
  })
  expect(await screen.findByText(/It does not answer/)).toBeTruthy()
  expect(await screen.findByText('Version 37cb70a')).toBeTruthy()
})

it.each<[string, () => Response | Promise<Response>]>([
  ['no network', () => Promise.reject(new TypeError('Failed to fetch'))],
  ['an error of the server', () => new Response('', { status: 500 })],
  [
    'a login page of a hotel in place of the API',
    () => new Response('<html>Sign in</html>', { headers: { 'content-type': 'text/html' } }),
  ],
])('says what to do after %s, and "Check again" recovers', async (_, broken) => {
  const answers = { ...good, '/api/health': broken }
  open(answers)
  expect(await screen.findByText(/No answer\. Check your connection/)).toBeTruthy()

  Object.assign(answers, good)
  await userEvent.click(await screen.findByRole('button', { name: 'Check again' }))
  expect(await screen.findByText('Version 37cb70a')).toBeTruthy()
  expect(screen.queryByText(/No answer\./)).toBeNull()
})
