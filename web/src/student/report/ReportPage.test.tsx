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
import { interview } from '../../room/made-up'
import { notAsked, report, skill } from './made-up'
import { ReportPage } from './ReportPage'
import type { Report } from './report'

const open = { state: 'finishing', can_go_on: true } as const
const silent = { reason: '', next_step: '' }

/** Opens the page. Each call of `continue` or `payer` moves on to the next report. */
function show(...reports: Partial<Report>[]) {
  const calls: string[] = []
  let at = 0
  vi.stubGlobal('fetch', async (request: Request) => {
    const path = new URL(request.url).pathname
    if (path.endsWith('/report')) return Response.json(report(reports[at]))
    if (path.endsWith('/continue') || path.endsWith('/payer')) {
      calls.push(path.split('/').at(-1) ?? '')
      at = Math.min(at + 1, reports.length - 1)
      return Response.json(interview({ state: 'finishing' }))
    }
    // As the server does for /api/sign-in. Without the cookie a write waits for it.
    // biome-ignore lint/suspicious/noDocumentCookie: the page reads this cookie the same way.
    document.cookie = 'csrftoken=made-up'
    return Response.json({})
  })
  const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const routeTree = createRootRoute({
    component: () => <ReportPage interview={interview()} />,
  })
  const router = createRouter({ routeTree, history: createMemoryHistory() })
  render(
    <QueryClientProvider client={queries}>
      <RouterProvider router={router as never} />
    </QueryClientProvider>,
  )
  return calls
}

const press = (name: string) => userEvent.click(screen.getByRole('button', { name }))

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it('a complete report asks for nothing', async () => {
  const calls = show({})
  await screen.findByText('You said what an index does, but not what it costs.')
  expect(calls).toEqual([])
  expect(screen.queryByRole('status')).toBeNull()
})

it('shows the scores and quotes while the words are written', async () => {
  const calls = show({ state: 'finishing', skills: [skill(silent)] })
  await screen.findByText('The explanation is being written.')
  screen.getByRole('button', { name: 'Databases 3 of 5' })
  screen.getByRole('link', { name: '‘It finds rows fast.’' })
  screen.getByText(/^Your scores and quotes are ready\./)
  expect(calls).toEqual([])
})

it('promises no explanation when nobody writes one', async () => {
  show({ state: 'finishing', has_writer: false, skills: [skill(silent)] })
  await screen.findByRole('link', { name: '‘It finds rows fast.’' })
  expect(screen.queryByText('The explanation is being written.')).toBeNull()
})

it('asks for the report when nobody writes it', async () => {
  const calls = show({ ...open, skills: [] }, {})
  await screen.findByText('Your report is complete.')
  expect(calls).toEqual(['continue'])
})

it('tries a failed report again by itself, then only with a press', async () => {
  const failed = { ...open, failed: true, skills: [skill(silent)] }
  const calls = show(open, failed, failed, {})
  await screen.findByText(/The explanations could not be written/)
  expect(calls).toEqual(['continue', 'continue'])
  screen.getByRole('link', { name: '‘It finds rows fast.’' })
  await press('Try again')
  await screen.findByText('Your report is complete.')
  expect(calls).toHaveLength(3)
})

it('takes free units only after a press', async () => {
  const empty = {
    ...open,
    failed: true,
    own_account: true,
    own_account_problem: 'no_money',
  } as const
  const calls = show(empty, {})
  await screen.findByText(/Your account at OpenRouter has no money left\./)
  expect(calls).toEqual([])
  await press('Use free units')
  await screen.findByText('Your report is complete.')
  expect(calls).toEqual(['payer'])
})

it('explains the difference between 0 and not asked', async () => {
  show({ skills: [skill({ score: 0 }), notAsked('Networks', 2)] })
  await screen.findByRole('button', { name: 'Databases 0 of 5' })
  await press('Networks Not asked')
  screen.getByText('The interview ended before this question, so it has no score.')
  screen.getByText(/‘0 of 5’ means that the question came and you showed nothing\./)
})

it('failed hidden tests stand below the score, also while the card is closed', async () => {
  const tests = { visible_passed: 3, visible: 3, hidden_passed: 5, hidden: 9 }
  show({ type: 'coding', skills: [skill(), skill({ skill: 'Code', tests })] })
  const card = await screen.findByRole('button', { name: 'Code 3 of 5' })
  expect(card.getAttribute('aria-expanded')).toBe('false')
  const line = screen.getByText(/3 of 3 visible tests passed, and 5 of 9 hidden ones\./)
  expect(line.textContent).toMatch(/^Your program is not right yet\. /)
})

it('a program that passed all tests is not called wrong', async () => {
  const tests = { visible_passed: 3, visible: 3, hidden_passed: 0, hidden: 0 }
  show({ type: 'coding', skills: [skill({ skill: 'Code', tests })] })
  await screen.findByText('3 of 3 visible tests passed. The hidden ones did not run on this code.')
  expect(screen.queryByText(/not right yet/)).toBeNull()
})
