import { type BrowserContext, expect, type Page } from '@playwright/test'
import { call, complaints, signIn, test } from './people'
import { hear, makeUpSound, sendPiece } from './voice'

// The listener is made up too and always hears 'The first spoken words.', see
// server/tests/fake_ai_server.py. The voice is the one of the device, so nothing loads.

const field = (page: Page) => page.getByLabel('Your answer')
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const state = (page: Page, text: string) => expect(page.getByText(text)).toBeVisible()
const look = (context: BrowserContext, id: string) => call(context, 'GET', `/api/interviews/${id}`)
const yourTurn = (page: Page) => state(page, 'Your turn. Speak.')
const WORDS = 'The first spoken words.'

type Options = { echo?: string; speech?: number }

/** Opens an interview by voice and waits until the person can speak. */
async function enter(page: Page, context: BrowserContext, options?: Options, choices = {}) {
  await makeUpSound(context, options)
  await signIn(context, 'Asha')
  await call(context, 'PATCH', '/api/me', { voice_on: true, voice: 'device', ...choices })
  const body = { key: crypto.randomUUID(), type: 'concepts', length: 'short', fields: ['os'] }
  const { id } = await call(context, 'POST', '/api/interviews', body)
  await page.goto(`/interviews/${id}`)
  await button(page, 'Turn on the microphone').click()
  await state(page, 'Say a sentence.')
  await button(page, 'Start').click()
  return id as string
}

test('an interview by voice, and the space key ends the answer', async ({ page, context }) => {
  const found = complaints(page)
  const id = await enter(page, context)
  await state(page, 'The interviewer speaks.')
  await yourTurn(page)
  const question = await page.locator('section p').first().innerText()
  expect(await page.evaluate(() => window.dvara.said.join(' '))).toBe(question)
  await hear(page, 'first')
  await expect(field(page)).toHaveValue(WORDS)
  await page.keyboard.press('Space')
  await expect(page.getByLabel('What was said')).toContainText(WORDS)
  await expect(field(page)).toHaveValue('')
  await yourTurn(page)
  expect(await page.evaluate(() => window.dvara.said.join(' '))).toContain('You mentioned')
  const { turns } = await look(context, id)
  expect(turns[0].answer).toBe(WORDS)
  expect(found).toEqual([])
})

test('after a silence the answer goes by itself, and a key stops that', async ({
  page,
  context,
}) => {
  const id = await enter(page, context)
  await yourTurn(page)
  await hear(page, 'first')
  await state(page, 'Your answer goes in 3 seconds.')
  await page.keyboard.press('Space')
  await yourTurn(page)
  await page.waitForTimeout(3500)
  expect((await look(context, id)).turns[0].answered).toBe(false)
  await hear(page, 'two')
  await state(page, 'Your answer goes in 3 seconds.')
  await expect(page.getByLabel('What was said')).toContainText(`${WORDS} ${WORDS}`)
})

test('a look at another tab stops the countdown', async ({ page, context }) => {
  await enter(page, context)
  await yourTurn(page)
  await hear(page, 'first')
  await state(page, 'Your answer goes in 3 seconds.')
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await yourTurn(page)
})

test('the words of the interviewer never come into the answer', async ({ page, context }) => {
  const pieces: string[] = []
  page.on('request', (request) => {
    if (request.url().includes('/speech')) pieces.push(request.url())
  })
  // The microphone hears the whole sentence of the interviewer, 4 s long.
  await enter(page, context, { echo: 'interviewer', speech: 4100 })
  await state(page, 'The interviewer speaks.')
  // A question has one sentence or more, and each one takes these 4 s.
  await expect(page.getByText('Your turn. Speak.')).toBeVisible({ timeout: 20_000 })
  await page.waitForTimeout(2500)
  expect(pieces).toEqual([])
  await expect(field(page)).toHaveValue('')
  await hear(page, 'first')
  await expect(field(page)).toHaveValue(WORDS)
  expect(pieces).toHaveLength(1)
})

/** The listener of this page answers each piece with its own number. */
async function listener(page: Page, answer: (number: number) => Promise<string | number>) {
  await page.route('**/speech?*', async (route) => {
    const number = Number(new URL(route.request().url()).searchParams.get('number'))
    const text = await answer(number)
    if (typeof text === 'string') return route.fulfill({ json: { number, text } })
    return route.fulfill({ status: text, json: { code: 'listener' } })
  })
}
const seconds = (count: number) => new Promise((resolve) => setTimeout(resolve, count * 1000))

test('the texts stand in the order of the words, not of the answers', async ({ page, context }) => {
  await listener(page, async (number) => {
    if (number === 1) await seconds(9)
    return `Piece ${number}.`
  })
  await enter(page, context)
  await yourTurn(page)
  await hear(page, 'first')
  await page.waitForTimeout(1200)
  await hear(page, 'two')
  await expect(page.getByText('More text is on its way.')).toBeVisible()
  await expect(field(page)).toHaveValue('')
  await expect(field(page)).toHaveValue('Piece 1. Piece 2.', { timeout: 10_000 })
})

test('a piece without a text: the page asks, and the person decides', async ({ page, context }) => {
  await listener(page, async (number) => {
    if (number === 2) await seconds(40)
    return `The first piece ${number}.`
  })
  const id = await enter(page, context)
  await yourTurn(page)
  await hear(page, 'first')
  await expect(field(page)).toHaveValue('The first piece 1.')
  await hear(page, 'two')
  await button(page, 'I am done').click()
  await state(page, 'Your words are on the way.')
  await expect(page.getByText('One part of your answer has no text yet.')).toBeVisible({
    timeout: 10_000,
  })
  await button(page, 'Send without it').click()
  await expect(page.getByLabel('What was said')).toContainText('The first piece 1.')
  expect((await look(context, id)).turns[0].answer).toBe('The first piece 1.')
})

test('when the listener is down, the page changes to typing and says why', async ({
  page,
  context,
}) => {
  test.setTimeout(60_000)
  await listener(page, async () => 503)
  await enter(page, context)
  await yourTurn(page)
  for (let pieces = 0; pieces < 3; pieces++) {
    await hear(page, 'first')
    await page.waitForTimeout(1000)
  }
  await expect(page.getByText('The listener does not answer')).toBeVisible({ timeout: 15_000 })
  await field(page).fill('The first typed words.')
  await button(page, 'Send answer').click()
  await expect(page.getByLabel('What was said')).toContainText('The first typed words.')
})

test('without units for the voice the page changes to typing and says why', async ({
  page,
  context,
}) => {
  const no = { code: 'voice_pot_empty', fields: [], seconds: 3600 }
  await page.route('**/speech?*', (route) => route.fulfill({ status: 429, json: no }))
  await enter(page, context)
  await yourTurn(page)
  await hear(page, 'first')
  await state(page, 'The free units of today do not reach for more speech.')
  await field(page).fill('The first typed words.')
  await button(page, 'Send answer').click()
  await expect(page.getByLabel('What was said')).toContainText('The first typed words.')
})

test('a visitor types, and nothing of the voice loads', async ({ page }) => {
  const found = complaints(page)
  await page.goto('/')
  await button(page, 'Ask me a question').click()
  await expect(field(page)).toBeFocused()
  await expect(button(page, 'Skip')).toBeVisible()
  await expect(button(page, 'Speak instead')).toHaveCount(0)
  expect(found).toEqual([])
})

test('a microphone that goes away in the middle loses nothing', async ({ page, context }) => {
  await enter(page, context)
  await yourTurn(page)
  const speech = hear(page, 'two')
  await page.waitForTimeout(2500)
  await page.evaluate(() => window.dvara.pullOut())
  await state(page, 'The microphone is gone. Your words until then are safe.')
  await expect(field(page)).toHaveValue(WORDS)
  await speech
  await button(page, 'Speak instead').click()
  await yourTurn(page)
  await hear(page, 'first')
  await expect(field(page)).toHaveValue(`${WORDS} ${WORDS}`)
})

for (const has of [true, false]) {
  const name = has ? 'that come late' : 'that never come'
  test(`nothing moves for the voices of the device ${name}`, async ({ page, context }) => {
    await page.addInitScript((has) => {
      // The page waits for one second. A slow computer must not miss it.
      if (has) AbortSignal.timeout = () => new AbortController().signal
      const voices: object[] = []
      const speechSynthesis = Object.assign(new EventTarget(), { getVoices: () => voices, voices })
      Object.defineProperty(window, 'speechSynthesis', { value: speechSynthesis })
    }, has)
    await signIn(context, 'Asha')
    await page.setViewportSize({ width: 320, height: 800 })
    await page.goto('/settings')
    const connect = button(page, 'Connect OpenRouter')
    const place = async () => (await connect.boundingBox())?.y
    await expect(connect).toBeVisible()
    const before = await place()
    if (has) {
      await page.evaluate(() => {
        const { voices } = speechSynthesis as unknown as { voices: object[] }
        voices.push({ localService: true, lang: 'en-US' })
        speechSynthesis.dispatchEvent(new Event('voiceschanged'))
      })
      await expect(page.getByRole('radio', { name: 'The voice of this device' })).toBeEnabled()
    } else await expect(page.getByText('Not available')).toBeVisible()
    expect(await place()).toBe(before)
  })
}

test('a choice counts also before the page knows the person', async ({ page, context }) => {
  await makeUpSound(context)
  await signIn(context, 'Asha')
  const body = { key: crypto.randomUUID(), type: 'concepts', length: 'short', fields: ['os'] }
  const { id } = await call(context, 'POST', '/api/interviews', body)
  let isFirst = true
  await page.route('**/api/me', async (route) => {
    if (route.request().method() === 'GET' && isFirst) {
      isFirst = false
      const answer = await route.fetch()
      await seconds(1)
      await route.fulfill({ response: answer })
    } else await route.continue()
  })
  await page.goto(`/interviews/${id}`)
  await page.getByText('I speak').click()
  await expect(page.getByText('The voice of this device')).toBeVisible()
})

test('a browser that refuses the microphone: help, and typing still works', async ({
  page,
  context,
}) => {
  await makeUpSound(context)
  await signIn(context, 'Asha')
  const body = { key: crypto.randomUUID(), type: 'concepts', length: 'short', fields: ['os'] }
  const { id } = await call(context, 'POST', '/api/interviews', body)
  await page.goto(`/interviews/${id}`)
  await page.getByText('I speak').click()
  await page.getByText('The voice of this device').click()
  for (const [error, help] of [
    ['NotAllowedError', 'The browser does not allow the microphone.'],
    ['NotFoundError', 'There is no microphone.'],
    ['NotReadableError', 'Another program uses the microphone.'],
  ] as const) {
    await page.evaluate((name) => {
      window.dvara.refuse = name
    }, error)
    await page.getByRole('button', { name: /microphone/ }).click()
    await state(page, help)
  }
  await page.getByText('I type').click()
  await button(page, 'Start').click()
  await expect(field(page)).toBeFocused()
  expect(await page.evaluate(() => window.dvara.said)).toEqual([])
})

test('a refresh in the middle of an answer keeps the words', async ({ page, context }) => {
  const id = await enter(page, context)
  await yourTurn(page)
  await hear(page, 'first')
  await expect(field(page)).toHaveValue(WORDS)
  await field(page).fill('My corrected words.')
  // The server has the next piece, but its text did not reach the page before the refresh.
  await sendPiece(context, id, 2)
  await page.reload()
  await expect(field(page)).toHaveValue(`My corrected words. ${WORDS}`)
  await button(page, 'Speak instead').click()
  await yourTurn(page)
  await hear(page, 'first')
  await expect(field(page)).toHaveValue(`My corrected words. ${WORDS} ${WORDS}`)
  const { turns } = await look(context, id)
  expect(turns[0].heard.map(({ number }: { number: number }) => number)).toEqual([1, 2, 3])
})

test('only one tab listens', async ({ page, context }) => {
  const id = await enter(page, context)
  await yourTurn(page)
  await hear(page, 'first')
  await expect(field(page)).toHaveValue(WORDS)
  const other = await context.newPage()
  await other.goto(`/interviews/${id}`)
  // The words come from the server, because this tab has no draft.
  await expect(field(other)).toHaveValue(WORDS)
  await button(other, 'Speak instead').click()
  await state(page, 'You speak in another tab now.')
  await yourTurn(other)
})

test('a word can be corrected while the next ones arrive', async ({ page, context }) => {
  await enter(page, context)
  await yourTurn(page)
  await hear(page, 'first')
  await expect(field(page)).toHaveValue(WORDS)
  await field(page).evaluate((one: HTMLTextAreaElement) => {
    one.focus()
    one.setSelectionRange(4, 9)
  })
  await hear(page, 'two')
  await expect(field(page)).toHaveValue(`${WORDS} ${WORDS}`)
  await page.keyboard.type('1st')
  await expect(field(page)).toHaveValue(`The 1st spoken words. ${WORDS}`)
})

test('the keyboard is always there', async ({ page, context }) => {
  const id = await enter(page, context)
  await yourTurn(page)
  const said = await page.evaluate(() => window.dvara.said)
  await button(page, 'Type instead').click()
  await expect(field(page)).toBeFocused()
  await page.keyboard.type('The first typed words.')
  await page.keyboard.press('ControlOrMeta+Enter')
  await expect(page.getByLabel('What was said')).toBeVisible()
  expect((await look(context, id)).turns[0].answer).toBe('The first typed words.')
  expect(await page.evaluate(() => window.dvara.said)).toEqual(said)
})

test('the model loads only after the choice, and without it the voice of the device speaks', async ({
  page,
  context,
}) => {
  const asked: string[] = []
  await page.route('https://huggingface.co/**', (route) => {
    asked.push(route.request().url())
    return route.abort()
  })
  await makeUpSound(context)
  await signIn(context, 'Asha')
  const body = { key: crypto.randomUUID(), type: 'concepts', length: 'short', fields: ['os'] }
  const { id } = await call(context, 'POST', '/api/interviews', body)
  await page.goto(`/interviews/${id}`)
  await expect(page.getByText('I type')).toBeVisible()
  expect(asked).toEqual([])
  await page.getByText('I speak').click()
  await state(page, 'Delia and Aditya do not work in this browser.')
  expect(asked.length).toBeGreaterThan(0)
  await button(page, 'Turn on the microphone').click()
  await button(page, 'Start').click()
  await yourTurn(page)
  expect(await page.evaluate(() => window.dvara.said.length)).toBeGreaterThan(0)
  const me = await call(context, 'GET', '/api/me')
  expect([me.voice_on, me.voice]).toEqual([true, 'delia'])
})

test('the settings keep the voice, and the licences are open to everybody', async ({
  page,
  context,
}) => {
  await makeUpSound(context)
  await signIn(context, 'Asha')
  await page.goto('/settings')
  await page.getByText('Aditya').click()
  await page.getByRole('checkbox', { name: /^Only I end my answer/ }).press('Space')
  await expect(page.getByText('Saved.')).toBeVisible()
  await page.reload()
  await expect(page.getByRole('radio', { name: /^Aditya/ })).toBeChecked()
  await expect(page.getByRole('checkbox', { name: /^Only I end my answer/ })).toBeChecked()
  const sample = page.waitForResponse(/aditya.*\.mp3$/)
  await button(page, 'Listen to Aditya').click()
  expect((await sample).ok()).toBe(true)
  await page.getByRole('link', { name: 'Licences' }).click()
  await page.getByText('Apache License 2.0', { exact: true }).click()
  await expect(page.getByText('TERMS AND CONDITIONS FOR USE').first()).toBeVisible()
})

for (const [width, height] of [
  [320, 640],
  [1280, 800],
] as const) {
  test(`the room by voice fits into ${width} x ${height}`, async ({ page, context }) => {
    await page.setViewportSize({ width, height })
    await enter(page, context)
    await yourTurn(page)
    await expect(button(page, 'I am done')).toBeInViewport({ ratio: 1 })
    await expect(button(page, 'Type instead')).toBeInViewport({ ratio: 1 })
    const tooWide = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(tooWide).toBe(0)
  })
}
