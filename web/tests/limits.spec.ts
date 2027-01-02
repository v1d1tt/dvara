import { type BrowserContext, expect, type Page } from '@playwright/test'
import { call, complaints, newTeam, signIn, test } from './people'

const field = (page: Page) => page.getByLabel('Your answer')
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const link = (page: Page, name: string) => page.getByRole('link', { name, exact: true })
const state = (page: Page, text: string) => expect(page.getByText(text)).toBeVisible()

// The same words as in server/tests/fake_ai_server.py.
const OWN_KEY = 'made-up-key-of-openrouter-for-tests-7f3a'

async function begin(context: BrowserContext, page: Page) {
  const body = { key: crypto.randomUUID(), type: 'concepts', length: 'short', fields: ['os'] }
  const { id } = await call(context, 'POST', '/api/interviews', body)
  await page.goto(`/interviews/${id}`)
  return id as string
}

async function connect(page: Page) {
  await page.goto('/settings')
  await button(page, 'Connect OpenRouter').click()
  await state(page, 'OpenRouter is connected.')
}

test('a visitor tries one question and sees what the answers showed', async ({ page, context }) => {
  const found = complaints(page)
  await page.goto('/')
  await state(page, 'An AI model at Cloudflare reads your answers')
  await button(page, 'Ask me a question').click()
  await expect(field(page)).toBeFocused()
  await state(page, 'Question 1 of 1')
  await field(page).fill('The first thing is this.')
  await button(page, 'Send answer').click()
  await expect(page.getByLabel('What was said')).toBeVisible()

  // The cookie opens this one question and nothing else, and a script cannot read it.
  const cookie = (await context.cookies()).find(({ name }) => name === 'interview')
  expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Lax' })
  for (const path of ['/api/me', '/api/interviews', '/api/teams']) {
    expect((await context.request.get(path)).status(), path).toBe(401)
  }

  // A second press in the same browser is the same question.
  const address = page.url()
  await link(page, 'Dvara').click()
  await button(page, 'Ask me a question').click()
  await expect(page.getByLabel('What was said')).toContainText('The first thing is this.')
  expect(page.url()).toBe(address)

  while (await button(page, 'Skip').isVisible()) {
    const sent = page.waitForResponse('**/answers')
    await button(page, 'Skip').click()
    await sent
    await page.waitForTimeout(100)
  }
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^You explained 1 of \d points$/)
  await expect(link(page, '‘The first thing is this.’')).toBeVisible()
  // Nobody writes an explanation for a visitor.
  await expect(page.getByText('The explanation is being written.')).toHaveCount(0)
  await button(page, 'Turn the card').click()
  await expect(page.getByText('What you left out')).toBeVisible()
  await expect(page.getByText('A better answer')).toHaveCount(0)
  await link(page, 'Sign in').click()
  await expect(page).toHaveURL('/sign-in?next=%2Fpractise')
  expect(found).toEqual([])
})

test('the fourth question of one network waits for the next day', async ({ page, context }) => {
  for (let count = 0; count < 3; count++) {
    await call(context, 'POST', '/api/trial', { type: 'concepts' })
    await context.clearCookies()
  }
  await page.goto('/')
  await button(page, 'Ask me a question').click()
  await expect(page.getByRole('alert')).toHaveText(
    /^Your network had its free questions for today\. New ones at \d\d:\d\d\.$/,
  )
  await expect(link(page, 'Or sign in for a whole interview')).toBeVisible()
})

test('without units the first page says when new ones come', async ({ page }) => {
  const json = { students: true, visitors: false, new_at: '2027-01-02T00:00:00Z' }
  await page.route('**/api/budget', (route) => route.fulfill({ json }))
  await page.goto('/')
  await state(page, 'The free questions for visitors are used up for today.')
  await expect(button(page, 'Ask me a question')).toHaveCount(0)
  await expect(link(page, 'Sign in for a whole interview')).toBeVisible()
})

test('the third interview of a day waits, or runs on the own account', async ({
  page,
  context,
}) => {
  await signIn(context, 'Asha')
  await page.goto('/practise')
  await state(page, 'Today: 0 of 2 interviews. New ones at 00:00.')
  for (let count = 0; count < 2; count++) {
    await begin(context, page)
    await button(page, 'Start').click()
    await field(page).fill('My words.')
    await button(page, 'Send answer').click()
    await expect(field(page)).toHaveValue('')
  }
  await link(page, 'Dvara').click()
  await state(page, 'Today: 2 of 2 interviews.')
  await state(page, 'You started all your free interviews for today.')

  const id = await begin(context, page)
  await button(page, 'Start').click()
  await expect(page.getByRole('alert')).toHaveText(
    /^You started your free interviews for today\. New ones at \d\d:\d\d\.$/,
  )
  await expect(link(page, 'Connect your own account')).toBeVisible()

  await connect(page)
  await page.goto('/practise')
  await state(page, 'Your own account pays for new interviews')
  await page.goto(`/interviews/${id}`)
  await button(page, 'Start').click()
  await button(page, 'Use my own account').click()
  await state(page, 'Your own account at OpenRouter pays for the AI.')
  await button(page, 'Start').click()
  await expect(field(page)).toBeFocused()
})

test('an own account: connect, use, a problem, remove', async ({ page, context }) => {
  const answers: string[] = []
  page.on('response', async (response) => {
    if (response.url().includes('/api/')) answers.push(await response.text().catch(() => ''))
  })
  await signIn(context, 'Asha')
  await connect(page)
  await state(page, 'The key ends with 7f3a.')
  await begin(context, page)
  await button(page, 'Start').click()
  await field(page).fill('The first thing is this.')
  await button(page, 'Send answer').click()
  await expect(page.getByLabel('What was said')).toBeVisible()

  await field(page).fill('I have no money.')
  await button(page, 'Send answer').click()
  await state(page, 'Your answer is saved. Your account at OpenRouter has no money left.')
  await button(page, 'Try again').click()
  await state(page, 'Your answer is saved. Your account at OpenRouter has no money left.')
  await button(page, 'Use free units').click()
  await state(page, 'Your turn.')
  await expect(field(page)).toHaveValue('')

  await page.goto('/settings')
  await button(page, 'Remove the own account').click()
  await button(page, 'Remove the key').click()
  await state(page, 'Dvara deleted the key. At OpenRouter the key stays until you delete it')
  await expect(button(page, 'Connect OpenRouter')).toBeVisible()
  expect(answers.length).toBeGreaterThan(8)
  expect(answers.filter((text) => text.includes(OWN_KEY))).toEqual([])
})

test('a removed account stops an open interview, and nothing changes in silence', async ({
  page,
  context,
}) => {
  await signIn(context, 'Asha')
  await connect(page)
  const id = await begin(context, page)
  await button(page, 'Start').click()
  await field(page).fill('My words.')
  await call(context, 'DELETE', '/api/me/own-account')
  await button(page, 'Send answer').click()
  await state(page, 'Your own account is not connected any more. How do you want to go on?')
  expect((await call(context, 'GET', `/api/interviews/${id}`)).own_account).toBe(true)
  await expect(link(page, 'Open the settings')).toBeVisible()
})

test('a return that this session did not start connects nothing', async ({ page, context }) => {
  await signIn(context, 'Asha')
  await page.goto('/api/me/own-account/callback?value=of-a-stranger&code=made-up-code')
  await state(page, 'OpenRouter is not connected.')
  expect((await call(context, 'GET', '/api/me')).own_account).toBeNull()
})

test('the owner connects an account for the team', async ({ page, context }) => {
  await signIn(context, 'Asha')
  const team = await newTeam(context, 'Hiring team')
  await page.goto(`/teams/${team}`)
  await button(page, 'Connect OpenRouter').click()
  await state(page, 'OpenRouter is connected.')
  expect(new URL(page.url()).pathname).toBe(`/teams/${team}`)
  await state(page, 'The key ends with 7f3a.')
})

test('no units in the middle: the text stays, the seconds show', async ({ page, context }) => {
  await signIn(context, 'Asha')
  await begin(context, page)
  await button(page, 'Start').click()
  await field(page).fill('My long answer.')
  const no = { status: 429, json: { code: 'pot_empty', fields: [], seconds: 3600 } }
  await page.route('**/answers', (route) => route.fulfill(no))
  await button(page, 'Send answer').click()
  await state(page, 'The free AI units of today are used up for everybody. New ones at')
  await expect(field(page)).toHaveValue('My long answer.')
  await expect(link(page, 'Connect your own account')).toBeVisible()
  await page.unroute('**/answers')

  await button(page, 'Send answer').click()
  await expect(page.getByLabel('What was said')).toContainText('My long answer.')
})

test('too many calls: the seconds show, and the text stays', async ({ page, context }) => {
  await signIn(context, 'Asha')
  const id = await begin(context, page)
  await button(page, 'Start').click()
  await field(page).fill('My words.')
  // The counter starts again with each minute of the clock.
  const left = 60_000 - (Date.now() % 60_000)
  if (left < 10_000) await page.waitForTimeout(left)
  const token = (await context.cookies()).find(({ name }) => name === 'csrftoken')?.value ?? ''
  let status = 0
  for (let count = 0; count < 21 && status !== 429; count++) {
    const headers = { 'X-CSRFToken': token }
    const data = { turn: 99 }
    const answer = await context.request.post(`/api/interviews/${id}/hint`, { headers, data })
    status = answer.status()
  }
  expect(status).toBe(429)
  await button(page, 'Send answer').click()
  await expect(
    page.getByText(/^These were too many calls in one minute\. Wait \d+ seconds? and try again\.$/),
  ).toBeVisible()
  await expect(field(page)).toHaveValue('My words.')
  await expect(button(page, 'Send answer')).toBeEnabled()
})

for (const [width, height] of [
  [320, 640],
  [375, 720],
  [768, 1024],
  [1280, 800],
] as const) {
  test(`the new parts fit into ${width} x ${height}`, async ({ page, context }) => {
    await page.setViewportSize({ width, height })
    const fits = async () => {
      const tooWide = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      )
      expect(tooWide, page.url()).toBe(0)
    }
    await page.goto('/')
    await expect(button(page, 'Ask me a question')).toBeVisible()
    await fits()
    await signIn(context, 'Asha')
    await connect(page)
    await fits()
    await begin(context, page)
    await button(page, 'Start').click()
    await field(page).fill('I have no money.')
    await button(page, 'Send answer').click()
    await state(page, 'has no money left.')
    await expect(button(page, 'Try again')).toBeInViewport({ ratio: 1 })
    await expect(button(page, 'Use free units')).toBeInViewport({ ratio: 1 })
    await fits()
  })
}

test('the room sends a stranger to the sign-in, and a newcomer to the last step', async ({
  page,
  context,
}) => {
  const address = `/interviews/${crypto.randomUUID()}`
  const next = encodeURIComponent(address)
  await page.goto(address)
  await expect(page).toHaveURL(`/sign-in?next=${next}`)
  await signIn(context)
  await page.goto(address)
  await expect(page).toHaveURL(`/welcome?next=${next}`)
})
