import { type Browser, type BrowserContext, expect, type Page } from '@playwright/test'
import { press, tabTo } from './keyboard'
import { call, complaints, newTeam, signIn, test } from './people'
import { hear, makeUpSound } from './voice'

// The AI services are made up, see server/tests/fake_ai_server.py.

const question = (text: string, type = 'concepts') => ({
  type,
  topic: '',
  text,
  reference: 'A sorted copy of a column.',
  points: ['It is sorted', 'It makes reading fast', 'It costs space'].map((text, at) => ({
    text,
    ask: 'Can you say more?',
    why: at > 0,
  })),
  harder: null,
  easier: null,
  minutes: 5,
})

const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: true })
const heading = (page: Page, name: string) =>
  expect(page.getByRole('heading', { level: 1, name, exact: true })).toBeVisible()
const field = (page: Page) => page.getByLabel('Your answer')

/** A team with an opening and a saved guide with two questions. */
async function newOpening(context: BrowserContext, type = 'concepts') {
  await signIn(context, 'Ravi')
  const team = await newTeam(context, 'Blue Kite')
  const { id } = await call(context, 'POST', `/api/teams/${team}/openings`, {
    key: crypto.randomUUID(),
    title: 'Backend developer',
    contact_line: 'Write to hr@bluekite.example',
    next_steps: 'We write to you within a week.',
  })
  const questions = [question('What is an index?'), question('What is a lock?', type)]
  const guide = { skills: [{ name: 'Databases', questions }] }
  await call(context, 'PUT', `/api/openings/${id}/guide`, { version: 1, guide })
  return id as string
}

async function newCandidate(context: BrowserContext, opening: string, more: object = {}) {
  const ends_at = new Date(Date.now() + 7 * 86_400_000).toISOString()
  const body = { key: crypto.randomUUID(), label: 'Candidate 1', ends_at, ...more }
  const made = await call(context, 'POST', `/api/openings/${opening}/invites`, body)
  return { invite: made.invite as string, link: `/i#${made.token}` }
}

/** Another person, or the same one with another device. */
const device = async (browser: Browser) => (await browser.newContext()).newPage()

async function agree(page: Page, link: string) {
  await page.goto(link)
  await button(page, 'Go on').click()
  await page.getByLabel('Your name').fill('Asha Rao')
  await page.getByRole('checkbox').check({ force: true })
  await button(page, 'I agree').click()
  await expect(button(page, 'Start')).toBeVisible()
}

async function answer(page: Page, text: string) {
  await field(page).fill(text)
  await button(page, 'Send answer').click()
}

test('from the invite to the last page with the keyboard only', async ({
  page,
  context,
  browser,
}) => {
  const opening = await newOpening(context)
  const found = complaints(page)
  await page.goto(`/openings/${opening}`)
  await tabTo(page, page.getByLabel('Label for the candidate'))
  await page.keyboard.type('Candidate 7')
  await press(page, button(page, 'Lock the guide and make a link'))
  const made = page.getByLabel('The link for Candidate 7')
  await expect(made).toHaveValue(/\/i#.{20,}$/)
  await expect(page.getByText('The guide is locked since the first invite')).toBeVisible()
  await expect(page.getByRole('list', { name: 'Candidates' })).toContainText('Not opened')

  const guest = await device(browser)
  const asked: string[] = []
  guest.on('request', (request) => asked.push(request.url()))
  found.push(...complaints(guest))
  const link = new URL(await made.inputValue())
  await guest.goto(link.pathname + link.hash)
  await heading(guest, 'Backend developer')
  await expect(guest.getByText('Blue Kite invites you to an interview')).toBeVisible()
  await expect(guest.getByText('Write to hr@bluekite.example')).toBeVisible()
  await expect(guest).toHaveURL(/\/i$/)
  await press(guest, button(guest, 'Go on'))

  // No tick is set, and without a name and a tick nothing starts.
  await heading(guest, 'Before you say yes')
  await expect(guest.getByRole('checkbox')).not.toBeChecked()
  await press(guest, button(guest, 'I agree'))
  await expect(guest.getByText('Write your name.')).toBeVisible()
  await expect(guest.getByText('Without your yes there is no interview.')).toBeVisible()
  await tabTo(guest, guest.getByLabel('Your name'))
  await guest.keyboard.type('Asha Rao')
  await press(guest, guest.getByRole('checkbox'), 'Space')
  await press(guest, button(guest, 'I agree'))

  await heading(guest, 'Backend developer')
  await expect(guest.getByText('In practice nobody else sees this')).toBeHidden()
  await press(guest, button(guest, 'Start'))
  await expect(field(guest)).toBeFocused()
  await guest.keyboard.type('The first and the second thing.')
  await guest.keyboard.press('ControlOrMeta+Enter')
  await expect(guest.getByLabel('What was said')).toContainText('The first and the second thing.')
  await guest.reload()
  await expect(guest.getByLabel('What was said')).toContainText('The first and the second thing.')

  await press(guest, button(guest, 'End interview'))
  await press(guest, guest.getByRole('alertdialog').getByRole('button', { name: 'End interview' }))
  await heading(guest, 'Thank you, this is the end')
  await expect(guest.getByText('We write to you within a week.')).toBeVisible()
  await guest.reload()
  await heading(guest, 'Thank you, this is the end')

  await page.reload()
  await expect(page.getByRole('list', { name: 'Candidates' })).toContainText('Finished')
  const token = link.hash.slice(1)
  expect(asked.filter((url) => url.includes(token))).toEqual([])
  expect(found).toEqual([])
  await guest.context().close()
})

test('the newest device goes on, and the old one says so', async ({ context, browser }) => {
  const { link } = await newCandidate(context, await newOpening(context))
  const laptop = await device(browser)
  await agree(laptop, link)
  await button(laptop, 'Start').click()
  await answer(laptop, 'The first thing.')
  await expect(laptop.getByLabel('What was said')).toContainText('The first thing.')
  await field(laptop).fill('I was writing this.')

  const phone = await device(browser)
  await phone.goto(link)
  await expect(phone.getByLabel('What was said')).toContainText('The first thing.')
  await button(laptop, 'Send answer').click()
  await heading(laptop, 'Your interview is open in another browser')

  // The text that was not sent is still there.
  await button(laptop, 'Go on here').click()
  await expect(field(laptop)).toHaveValue('I was writing this.')
  // The phone learns it when the person comes back to the tab, before they type.
  await phone.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
  await heading(phone, 'Your interview is open in another browser')
  // That look takes nothing: the laptop still has the interview.
  await button(laptop, 'Send answer').click()
  await expect(laptop.getByLabel('What was said')).toContainText('I was writing this.')
  await Promise.all([laptop.context().close(), phone.context().close()])
})

test('a no in the middle takes two clicks, and the link is over', async ({
  page,
  context,
  browser,
}) => {
  const opening = await newOpening(context)
  const { link } = await newCandidate(context, opening)
  const guest = await device(browser)
  await agree(guest, link)
  await button(guest, 'Start').click()
  await answer(guest, 'The first thing.')
  await expect(guest.getByLabel('What was said')).toContainText('The first thing.')
  await button(guest, 'End interview').click()
  await button(guest, 'Say no and delete all').click()
  await heading(guest, 'You said no')
  await guest.reload()
  await expect(guest.getByText('This page needs your link.')).toBeVisible()
  await guest.goto('/')
  await guest.goto(link)
  await heading(guest, 'This link does not open an interview')

  await page.goto(`/openings/${opening}`)
  const list = page.getByRole('list', { name: 'Candidates' })
  await expect(list).toContainText('Candidate 1')
  await expect(list).toContainText('Declined on')
  await expect(list.getByRole('button')).toHaveCount(0)
  await guest.context().close()
})

test('a wrong and a stopped link show the same page without names', async ({
  page,
  context,
  browser,
}) => {
  const opening = await newOpening(context)
  const { link } = await newCandidate(context, opening)
  await page.goto(`/openings/${opening}`)
  await button(page, 'Change Candidate 1').click()
  await button(page, 'Stop the link of Candidate 1').click()
  await button(page, 'Stop it').click()
  await expect(page.getByRole('list', { name: 'Candidates' })).toContainText('Stopped')

  const texts: string[] = []
  for (const address of [link, '/i#a-link-that-nobody-made']) {
    const guest = await device(browser)
    await guest.goto(address)
    await heading(guest, 'This link does not open an interview')
    texts.push(await guest.locator('body').innerText())
    await guest.context().close()
  }
  expect(texts[0]).toBe(texts[1])
  expect(texts[0]).not.toMatch(/Blue Kite|Backend developer|Ravi|Candidate 1/)
})

test('a member moves the last day and makes a new attempt with a reason', async ({
  page,
  context,
}) => {
  const opening = await newOpening(context)
  await newCandidate(context, opening, { extra_time: 50 })
  await page.goto(`/openings/${opening}`)
  const list = page.getByRole('list', { name: 'Candidates' })
  await expect(list).toContainText('50% more time')
  await button(page, 'Change Candidate 1').click()
  await button(page, 'Move the last day').click()
  await expect(page.getByText('Saved.')).toBeVisible()
  await button(page, 'Give a new attempt').click()
  await button(page, 'Make a new attempt').click()
  await expect(page.getByText('Write a reason.')).toBeVisible()
  await page.getByLabel('Reason for a new attempt').fill('The network was down')
  await button(page, 'Make a new attempt').click()
  await expect(page.getByLabel('The link for the new attempt')).toHaveValue(/\/i#.{20,}$/)
  await button(page, 'I have copied it').click()
  await expect(list).toContainText('attempt 2 because: The network was down')
  await expect(list).toContainText('Attempt 1: Stopped.')
})

test('a candidate speaks and adds a CV without an account', async ({ context, browser }) => {
  const { link } = await newCandidate(context, await newOpening(context, 'cv'))
  const guests = await browser.newContext()
  await makeUpSound(guests)
  const guest = await guests.newPage()
  const asked: string[] = []
  guest.on('request', (request) => asked.push(new URL(request.url()).pathname))
  await agree(guest, link)
  await guest.getByLabel('Text of your CV').fill('I built a shop with Postgres.')
  await button(guest, 'Save the CV').click()
  await expect(guest.getByText('Your CV is saved.')).toBeVisible()

  await guest.getByText('I speak').click()
  await guest.getByText('The voice of this device').click()
  await button(guest, 'Turn on the microphone').click()
  await expect(guest.getByText('Say a sentence.')).toBeVisible()
  await button(guest, 'Start').click()
  await expect(guest.getByText('Your turn. Speak.')).toBeVisible()
  await hear(guest, 'first')
  await expect(field(guest)).toHaveValue(/The first spoken words\./)
  expect(asked.filter((path) => path === '/api/me')).toEqual([])
  await guests.close()
})

test('a member tries the interview, and it is no candidate', async ({ page, context }) => {
  const opening = await newOpening(context)
  await page.goto(`/openings/${opening}`)
  await button(page, 'Start a test run').click()
  await heading(page, 'Test run')
  await button(page, 'Start').click()
  await answer(page, 'The first thing.')
  await expect(page.getByLabel('What was said')).toContainText('The first thing.')
  await button(page, 'End interview').click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'End interview' }).click()
  await heading(page, 'Test run')
  await page.getByRole('link', { name: 'Back to the opening' }).click()
  await expect(page.getByText('No candidates yet.', { exact: true })).toBeVisible()
  await expect(button(page, 'Lock the guide and make a link')).toBeVisible()
})

test('the pages of a candidate fit on a small phone', async ({ page, context, browser }) => {
  const opening = await newOpening(context, 'cv')
  const { link } = await newCandidate(context, opening, { label: 'A label that is rather long' })
  const guest = await device(browser)
  await guest.setViewportSize({ width: 320, height: 640 })
  const fits = async (view: Page, name: string) => {
    const wide = await view.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    expect(wide, name).toBeLessThanOrEqual(0)
  }
  await guest.goto(link)
  await heading(guest, 'Backend developer')
  await fits(guest, 'start')
  await button(guest, 'Go on').click()
  await fits(guest, 'consent')
  await guest.reload()
  await agree(guest, link)
  await fits(guest, 'before')
  await button(guest, 'Start').click()
  await button(guest, 'End interview').click()
  await expect(button(guest, 'Say no and delete all')).toBeVisible()
  await fits(guest, 'dialog')
  await guest.getByRole('alertdialog').getByRole('button', { name: 'End interview' }).click()
  await heading(guest, 'Thank you, this is the end')
  await fits(guest, 'last')
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto(`/openings/${opening}`)
  await button(page, /^Change A label/).click()
  await fits(page, 'opening')
  await guest.context().close()
})
