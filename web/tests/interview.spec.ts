import { type BrowserContext, expect, type Page } from '@playwright/test'
import { call, complaints, signIn, test } from './people'

// The AI services are made up, see server/tests/fake_ai_server.py. An answer with the word
// 'first' shows the first point of the card, and so on. 'fourth' is no point of some cards.

/** Opens the room of a new interview. */
async function enter(page: Page, context: BrowserContext, length: 'short' | 'full' = 'short') {
  await signIn(context, 'Asha')
  const body = { key: crypto.randomUUID(), type: 'concepts', length, fields: ['dsa', 'os'] }
  const { id } = await call(context, 'POST', '/api/interviews', body)
  await call(context, 'POST', `/api/interviews/${id}/start`)
  await page.goto(`/interviews/${id}`)
  await expect(field(page)).toBeFocused()
  return id as string
}

const field = (page: Page) => page.getByLabel('Your answer')
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const state = (page: Page, text: string) => expect(page.getByText(text)).toBeVisible()
const look = (context: BrowserContext, id: string) => call(context, 'GET', `/api/interviews/${id}`)

test('a whole interview with the keyboard only', async ({ page, context, browserName }) => {
  const found = complaints(page)
  await signIn(context, 'Asha')
  await page.goto('/practise')
  await expect(page.getByRole('heading', { name: 'Where your answers go' })).toBeVisible()
  const next = browserName === 'webkit' ? 'Alt+Tab' : 'Tab'
  const go = async (name: string) => {
    for (let presses = 0; presses < 20; presses++) {
      if (await button(page, name).evaluate((one) => one === document.activeElement)) break
      await page.keyboard.press(next)
    }
    await expect(button(page, name)).toBeFocused()
    await page.keyboard.press('Enter')
  }
  await go('Go to the interview')
  await expect(page.getByRole('heading', { level: 1, name: 'Concepts interview' })).toBeVisible()
  await go('Start')

  await expect(field(page)).toBeFocused()
  const question = await page.locator('section p').first().innerText()
  await page.keyboard.type('The first thing is this.')
  await page.keyboard.press('ControlOrMeta+Enter')

  // The follow-up stands under what was said, and the focus is in its empty field.
  await expect(page.getByLabel('What was said')).toContainText(question)
  await expect(page.getByLabel('What was said')).toContainText('The first thing is this.')
  await expect(field(page)).toBeFocused()
  await expect(field(page)).toHaveValue('')
  await expect(field(page)).toHaveAccessibleDescription(
    /^You mentioned something about the topic\./,
  )
  await expect(page).toHaveTitle('Question 1 of 3 - Dvara')

  await go('Hint')
  await expect(page.getByText(/^Hint: /)).toBeVisible()
  await expect(field(page)).toBeFocused()
  await go('Skip')
  await expect(page.getByRole('region', { name: /^Question 2 of 3/ })).toBeVisible()
  await expect(field(page)).toBeFocused()
  await go('Skip')
  await expect(page.getByRole('region', { name: /^Question 3 of 3/ })).toBeVisible()
  await expect(field(page)).toBeFocused()
  await go('Skip')

  await expect(page.getByRole('heading', { name: 'What was said' })).toBeVisible()
  await state(page, 'You reached the last question.')
  await expect(page.locator('mark')).toHaveText(/^The first thing is this\./)
  await state(page, 'Your report is complete.')
  await expect(page.getByText('You skipped this question.', { exact: true })).toHaveCount(3)
  await page.getByRole('link', { name: 'Go to your interviews' }).click()
  await expect(page.getByText(/Finished\. .* [0-5] of 5/)).toBeVisible()
  expect(found).toEqual([])
})

test('a refresh loses nothing: not the text and not the signals', async ({ page, context }) => {
  const id = await enter(page, context)
  await field(page).fill('Half of an ans')
  await page.reload()
  await expect(field(page)).toHaveValue('Half of an ans')
  await button(page, 'Send answer').click()
  await expect(page.getByLabel('What was said')).toContainText('Half of an ans')
  await page.reload()
  await expect(field(page)).toHaveValue('')
  const { turns } = await look(context, id)
  expect(turns.map((turn: { answer: string }) => turn.answer)).toEqual(['Half of an ans', ''])
  expect(await page.evaluate(() => JSON.stringify(sessionStorage))).not.toContain('Half')
})

test('a second window goes on, and the first one keeps its text', async ({ page, context }) => {
  const id = await enter(page, context)
  const other = await context.newPage()
  await other.goto(`/interviews/${id}`)
  await field(page).fill('My own long text.')
  await field(other).fill('The first, from the other window.')
  await button(other, 'Send answer').click()
  await expect(other.getByLabel('What was said')).toBeVisible()

  await button(page, 'Send answer').click()
  await state(page, 'The interview went on in another window.')
  await expect(field(page)).toHaveValue('My own long text.')
  await expect(page.getByLabel('What was said')).toContainText('from the other window')
  expect((await look(context, id)).turns).toHaveLength(2)

  await button(page, 'Send answer').click()
  await expect(field(page)).toHaveValue('')
  expect((await look(context, id)).turns[1].answer).toBe('My own long text.')
})

test('a lost connection before the answer arrives', async ({ page, context }) => {
  const id = await enter(page, context)
  await field(page).fill('My words.')
  await page.route('**/api/interviews/**', (route) => route.abort())
  await button(page, 'Send answer').click()
  await state(page, 'No answer. Check your connection and try again. Your text stays in this tab.')
  await expect(field(page)).toHaveValue('My words.')
  await field(page).fill('My better words.')
  await button(page, 'Try again').click()
  await state(page, 'No answer. Check your connection')
  await page.unroute('**/api/interviews/**')
  await button(page, 'Try again').click()
  await state(page, 'Your turn.')
  await expect(field(page)).toHaveValue('My better words.')
  expect((await look(context, id)).turns[0].answered).toBe(false)
})

test('a lost connection after the answer arrived: it is not sent twice', async ({
  page,
  context,
}) => {
  const id = await enter(page, context)
  await page.route('**/answers', async (route) => {
    await route.fetch()
    await route.abort()
  })
  await field(page).fill('The first one.')
  await button(page, 'Send answer').click()
  await state(page, 'No answer. Check your connection')
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await expect(page.getByLabel('What was said')).toContainText('The first one.')
  await expect(field(page)).toHaveValue('')
  expect((await look(context, id)).turns).toHaveLength(2)
})

test('an open answer on the server: the page waits and then goes on', async ({ page, context }) => {
  const id = await enter(page, context)
  const real = await look(context, id)
  const thinking = {
    ...real,
    state: 'thinking',
    turns: [{ ...real.turns[0], answered: true, answer: 'Sent before.' }],
  }
  let looks = 0
  await page.route(`**/api/interviews/${id}`, (route) =>
    ++looks < 3 ? route.fulfill({ json: thinking }) : route.continue(),
  )
  await page.reload()
  await state(page, 'The interviewer reads your answer.')
  await state(page, 'Sent before.')
  await state(page, 'Your turn.')
  await expect(field(page)).toBeFocused()
})

test('when the models fail, the answer is safe and a button tries again', async ({
  page,
  context,
}) => {
  const id = await enter(page, context)
  const real = await look(context, id)
  const failed = {
    ...real,
    state: 'thinking',
    can_go_on: true,
    turns: [{ ...real.turns[0], answered: true, answer: 'My words.' }],
  }
  await page.route('**/answers', (route) => route.fulfill({ json: failed }))
  await page.route('**/continue', (route) =>
    route.fulfill({ json: { ...real, turns: [...failed.turns, { ...real.turns[0], number: 2 }] } }),
  )
  await field(page).fill('My words.')
  await button(page, 'Send answer').click()
  await state(page, 'Your answer is saved, but the interviewer does not answer now.')
  await expect(button(page, 'End interview')).toBeEnabled()
  await button(page, 'Try again').click()
  await state(page, 'Your turn.')
  await expect(field(page)).toBeFocused()
  await expect(field(page)).toHaveValue('')
})

test('an empty and a too long answer stay on the page', async ({ page, context }) => {
  const id = await enter(page, context)
  await button(page, 'Send answer').click()
  await state(page, 'Write an answer, or skip the question.')
  await expect(field(page)).toBeFocused()
  await field(page).fill('x'.repeat(8001))
  await state(page, 'Your answer has 1 more.')
  await button(page, 'Send answer').click()
  expect((await look(context, id)).turns[0].answered).toBe(false)
  await field(page).fill('x'.repeat(8000))
  await button(page, 'Send answer').click()
  await expect(page.getByLabel('What was said')).toBeVisible()
})

test('the end asks once more, and Escape goes back', async ({ page, context }) => {
  const id = await enter(page, context)
  await field(page).fill('Not sent.')
  await button(page, 'End interview').click()
  const dialog = page.getByRole('alertdialog', { name: 'End the interview?' })
  await expect(dialog.getByRole('button', { name: 'Go on' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(field(page)).toHaveValue('Not sent.')
  await button(page, 'End interview').click()
  await dialog.getByRole('button', { name: 'End interview' }).click()
  await state(page, 'You ended it.')
  await state(page, 'You did not answer this question.')
  expect((await look(context, id)).end_reason).toBe('person')
})

test('the signals of a turn arrive at the server', async ({ page, context, browserName }) => {
  await enter(page, context)
  const sent = page.waitForRequest('**/answers')
  await field(page).evaluate((one: HTMLTextAreaElement) => {
    const data = new DataTransfer()
    data.setData('text', 'pasted words')
    one.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }))
    for (const hidden of ['hidden', 'visible']) {
      Object.defineProperty(document, 'visibilityState', { value: hidden, configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
    }
  })
  await field(page).fill('pasted words')
  await button(page, 'Send answer').click()
  const { signals } = (await sent).postDataJSON()
  expect(signals).toMatchObject({ away_times: 1, away_seconds: 0 })
  expect(signals.first_character_seconds).toBeGreaterThanOrEqual(0)
  // Firefox gives no data to a paste event that a script makes.
  if (browserName !== 'firefox') expect(signals.pasted_characters).toBe(12)
})

test('the list opens, continues and deletes interviews', async ({ page, context }) => {
  const id = await enter(page, context)
  await page.getByRole('link', { name: 'Dvara' }).click()
  await expect(page.getByText(/Open, until /)).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Where your answers go' })).toHaveCount(0)
  await page.getByRole('listitem').getByRole('link').first().click()
  await expect(field(page)).toBeFocused()
  await page.goBack()
  await page.getByRole('button', { name: /^Delete / }).click()
  await page.getByRole('button', { name: 'Delete interview' }).click()
  await expect(page.getByRole('heading', { name: 'Where your answers go' })).toBeVisible()
  await page.goto(`/interviews/${id}`)
  await state(page, 'This is not there any more.')
  await expect(page.getByRole('link', { name: 'Go to your interviews' })).toBeVisible()
})

test('an interview needs a topic, and the choice arrives', async ({ page, context }) => {
  await signIn(context, 'Asha')
  await page.goto('/practise')
  for (const name of [/^Data structures/, /^Operating systems/, /^Databases/]) {
    await page.getByRole('checkbox', { name }).press('Space')
  }
  await button(page, 'Go to the interview').click()
  await state(page, 'Choose at least one topic.')
  await page.getByText('Databases').click()
  await page.getByText('Full', { exact: false }).first().click()
  await button(page, 'Go to the interview').click()
  await expect(page.getByText(/3 questions, at most 25 minutes\. Databases\./)).toBeVisible()
})

test('the settings switch Google off and on', async ({ page, context }) => {
  await signIn(context, 'Asha')
  await page.goto('/settings')
  const box = page.getByRole('checkbox', { name: 'Google may read my practice answers' })
  await expect(box).toBeChecked()
  await box.press('Space')
  await state(page, 'Saved.')
  await page.reload()
  await expect(box).not.toBeChecked()
  expect((await call(context, 'GET', '/api/me')).google_service).toBe(false)
})

for (const [width, height] of [
  [320, 640],
  [375, 720],
  [768, 1024],
  [1280, 800],
] as const) {
  test(`the room fits into ${width} x ${height}`, async ({ page, context }) => {
    await page.setViewportSize({ width, height })
    await enter(page, context, 'full')
    const fits = async () => {
      await expect(button(page, 'Send answer')).toBeInViewport({ ratio: 1 })
      const tooWide = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      )
      expect(tooWide).toBe(0)
    }
    await fits()
    await expect(field(page)).toBeInViewport({ ratio: 1 })
    await field(page).fill(`The first ${'word '.repeat(300)}${'x'.repeat(400)}`)
    await fits()
    await button(page, 'Send answer').click()
    await expect(page.getByLabel('What was said')).toBeVisible()
    await fits()
  })
}

test('with less motion nothing moves', async ({ page, context }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await enter(page, context)
  await field(page).fill('The first.')
  await button(page, 'Send answer').click()
  await expect(page.getByLabel('What was said')).toBeVisible()
  const times = await page.evaluate(() =>
    document.getAnimations().map((one) => one.effect?.getTiming().duration),
  )
  expect(times.every((time) => Number(time) <= 1)).toBe(true)
})
