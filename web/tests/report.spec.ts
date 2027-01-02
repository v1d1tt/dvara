import { type BrowserContext, expect, type Page } from '@playwright/test'
import { call, complaints, signIn, test } from './people'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const turnCard = (page: Page) => button(page, 'Turn the card').first()

/** An interview that ends early. The made-up AI finds 'first' and 'second' as points. */
async function finish(context: BrowserContext, ...answers: (string | null)[]) {
  await signIn(context, 'Asha')
  const body = {
    key: crypto.randomUUID(),
    type: 'concepts',
    length: 'short',
    fields: ['dsa', 'os'],
  }
  const { id } = await call(context, 'POST', '/api/interviews', body)
  let now = await call(context, 'POST', `/api/interviews/${id}/start`)
  for (const text of answers) {
    const answer = text === null ? { skip: true } : { text }
    now = await call(context, 'POST', `/api/interviews/${id}/answers`, {
      turn: now.turns.at(-1).number,
      signals: {},
      ...answer,
    })
  }
  if (now.state === 'listening') await call(context, 'POST', `/api/interviews/${id}/end`)
  return id as string
}

const FIRST = 'The first thing is this.'
const isComplete = (page: Page) =>
  expect(page.getByText('The explanation is being written.')).toHaveCount(0)

test('a quote leads to its sentence and the back button back, with the keyboard', async ({
  page,
  context,
}) => {
  const found = complaints(page)
  const id = await finish(context, `Well, let me think. ${FIRST} I hope so.`)
  await page.goto(`/interviews/${id}`)
  const quote = page.getByRole('link', { name: `‘${FIRST}’` })
  await quote.focus()
  await page.keyboard.press('Enter')
  const sentence = page.locator('mark', { hasText: FIRST })
  await expect(sentence).toBeFocused()
  await expect(sentence).toBeInViewport()
  await expect(page).toHaveURL(`/interviews/${id}#answer-1-2`)
  await page.goBack()
  await expect(quote).toBeFocused()
  await expect(quote).toBeInViewport()
  await expect(page).toHaveURL(`/interviews/${id}`)

  // The address alone leads to the sentence, also in a new tab.
  await page.goto('/practise')
  await page.goto(`/interviews/${id}#answer-1-2`)
  await expect(sentence).toBeFocused()
  await expect(sentence).toBeInViewport()
  expect(found).toEqual([])
})

test('the card turns, and the focus stays on the side that is visible', async ({
  page,
  context,
}) => {
  const id = await finish(context, FIRST, null)
  await page.goto(`/interviews/${id}`)
  await isComplete(page)
  await expect(
    page.getByText('You left out why it happens, and that is the main part.'),
  ).toBeVisible()
  await expect(page.getByText('A better answer')).toHaveCount(0)
  await turnCard(page).focus()
  await page.keyboard.press('Enter')
  await expect(button(page, 'Turn the card back')).toBeFocused()
  await expect(turnCard(page)).toHaveCount(0)
  await expect(page.getByText('What you left out')).toBeVisible()
  await expect(page.getByText(/^I would start with the short rule/).first()).toBeVisible()
  await expect(page.getByText('Explain it aloud to a friend today.')).toBeVisible()
  await page.keyboard.press('Enter')
  await expect(turnCard(page)).toBeFocused()
})

test('0 of 5 and not asked look different, and the page says what they mean', async ({
  page,
  context,
}) => {
  const id = await finish(context, null)
  await page.goto(`/interviews/${id}`)
  await expect(
    page.getByText('The interview is not finished: you did 1 of 3 questions.'),
  ).toBeVisible()
  const heads = page.getByRole('heading', { level: 3 }).getByRole('button')
  await expect(heads.first()).toHaveText(/0 of 5/)
  await expect(page.getByText('0 of 5. You skipped this question.')).toBeVisible()
  const silent = heads.filter({ hasText: 'Not asked' })
  if (await silent.count()) await expect(silent.first().locator('[aria-hidden]')).toHaveCount(0)
  await expect(page.getByText('‘Not asked’ means that it never came.')).toBeVisible()
  await isComplete(page)
})

test('the depth of each answer also stands in a table', async ({ page, context }) => {
  const id = await finish(context, FIRST, 'It is about the topic.')
  await page.goto(`/interviews/${id}`)
  await page.getByText('Show this as a table').click()
  await expect(page.getByRole('row', { name: /^1\. .* First answer Partly$/ })).toBeVisible()
  await expect(page.getByRole('row', { name: /^1\. .* Follow-up 1 Partly$/ })).toBeVisible()
})

test('the report fits each width, and with less motion nothing moves', async ({
  page,
  context,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const id = await finish(
    context,
    `The first ${'x'.repeat(300)}.`,
    'The second one. A wrong claim.',
  )
  await page.goto(`/interviews/${id}`)
  await isComplete(page)
  for (const width of [320, 375, 768, 1280]) {
    await page.setViewportSize({ width, height: 720 })
    const tooWide = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(tooWide, `at ${width}`).toBe(0)
  }
  await turnCard(page).click()
  const times = await page.evaluate(() =>
    document.getAnimations().map((one) => one.effect?.getTiming().duration),
  )
  expect(times.every((time) => Number(time) <= 1)).toBe(true)
  await expect(button(page, 'Turn the card back')).toBeFocused()
})

test('a stranger does not get the report', async ({ page, context, browser }) => {
  const id = await finish(context, FIRST)
  const other = await browser.newContext()
  await signIn(other, 'Ravi')
  expect((await other.request.get(`/api/interviews/${id}/report`)).status()).toBe(404)
  await other.close()
  await page.goto(`/interviews/${id}`)
  await expect(page.getByRole('link', { name: `‘${FIRST}’` })).toBeVisible()
})
