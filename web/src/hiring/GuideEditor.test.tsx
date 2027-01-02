import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import { GuideEditor } from './GuideEditor'
import { newQuestion } from './guide'
import type { Opening } from './queries'

const { key: _, ...question } = newQuestion()
const opening: Opening = {
  id: '6f1c1a52-0000-4000-8000-000000000000',
  team_id: '6f1c1a52-0000-4000-8000-000000000001',
  team_name: 'Blue',
  role: 'owner',
  title: 'Developer',
  description: 'A job.',
  contact_line: '',
  next_steps: '',
  camera: false,
  state: 'open',
  locked: true,
  candidates: 0,
  version: 1,
  saved_by: null,
  saved_at: null,
  guide: {
    skills: [
      {
        name: 'Databases',
        questions: [
          {
            ...question,
            text: 'What is an index?',
            points: [{ text: 'sorted', ask: 'Sorted?', why: true }],
          },
        ],
      },
    ],
  },
  guide_version: 2,
  guide_saved_by: 'Asha',
  guide_saved_at: '2027-01-02T10:00:00Z',
  missing: [],
  warnings: [],
  minutes_limit: 60,
  questions_limit: 8,
  score_tables: [],
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it('shows a locked guide without a way to change it', async () => {
  const calls = vi.fn()
  vi.stubGlobal('fetch', calls)
  render(
    <QueryClientProvider client={new QueryClient()}>
      <GuideEditor opening={opening} onDirty={() => {}} />
    </QueryClientProvider>,
  )
  expect(screen.getByText(/The guide is locked since the first invite/)).toBeTruthy()
  await userEvent.click(screen.getByRole('button', { name: /^Question 1: What is an index\?/ }))

  const fields = screen.getAllByRole('textbox') as HTMLInputElement[]
  expect(fields.length).toBeGreaterThan(3)
  for (const field of fields) expect(field.readOnly).toBe(true)
  for (const choice of screen.getAllByRole('combobox') as HTMLSelectElement[]) {
    expect(choice.disabled).toBe(true)
  }
  const buttons = screen.getAllByRole('button').map((button) => button.textContent ?? '')
  expect(buttons.join(' ')).not.toMatch(/Save|Add|Remove|Move|Up|Down|Draft/)
  expect(calls).not.toHaveBeenCalled()
})
