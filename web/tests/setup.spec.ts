import { expect, type Page } from '@playwright/test'
import { pdf } from './pdf'
import { call, complaints, signIn, test } from './people'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const type = (page: Page, name: string) => page.locator('label').filter({ hasText: name })
const SHA = 'c0ffee1'.padEnd(40, '0')
const CV = [
  'Asha Rao',
  'asha.rao@example.com | +91 98765 43210',
  'Flat 12, Lake Road, Pune, 411001',
  'Notes app: Built the search for 12000 notes with SQLite',
  'Notes app: Chose SQLite because one person writes at a time',
]

const choose = (page: Page, buffer: Buffer, name = 'cv.pdf') =>
  page.locator('input[type=file]').setInputFiles({ name, mimeType: 'application/pdf', buffer })

/** The made-up GitHub. Each path that is asked stands in the list. */
async function github(
  page: Page,
  commits: object | number,
  tree: object[] = [],
  truncated = false,
) {
  const asked: string[] = []
  const headers = {
    'access-control-allow-origin': '*',
    'access-control-expose-headers': 'x-ratelimit-reset',
    'x-ratelimit-reset': String(Math.floor(Date.now() / 1000) + 1800),
  }
  await page.route('https://api.github.com/**', (route) => {
    asked.push(route.request().url())
    if (typeof commits === 'number') return route.fulfill({ status: commits, headers, json: {} })
    return route.fulfill({
      headers,
      json: route.request().url().includes('/commits') ? commits : { tree, truncated },
    })
  })
  await page.route('https://raw.githubusercontent.com/**', (route) => {
    asked.push(route.request().url())
    const path = route.request().url().split(`/${SHA}/`)[1]
    return route.fulfill({
      headers,
      body: `# ${path}\ndef add_note(text):\n    return save(text)\n`,
    })
  })
  return asked
}
const file = (path: string, size = 900) => ({ path, size, type: 'blob', mode: '100644' })

test('a CV as a PDF gives facts, and the file never leaves the browser', async ({
  page,
  context,
}) => {
  const found = complaints(page)
  // Each request that can carry something. The body of a file is not readable here, so the type
  // and the address count too.
  const sent: string[] = []
  page.on('request', (request) => {
    if (request.method() === 'GET') return
    const type = request.headers()['content-type'] ?? 'no type'
    sent.push(
      `${request.method()} ${new URL(request.url()).pathname} ${type} ${request.postData()}`,
    )
  })
  await signIn(context, 'Asha')
  await page.goto('/practise')
  await expect(page.getByRole('radio', { name: /CV and project/ })).toBeDisabled()
  await page.getByRole('link', { name: /Add your CV/ }).click()
  await expect(page.getByRole('heading', { name: 'Your setup' })).toBeVisible()

  await choose(page, pdf({ pages: [CV] }))
  const text = page.getByLabel('Text of your CV')
  await expect(text).toHaveValue(/Built the search/)
  await expect(page.getByText(/We found: asha\.rao@example\.com/)).toBeVisible()
  await button(page, 'Take these out').click()
  await expect(text).not.toHaveValue(/98765|example\.com|Lake Road/)
  await expect(text).toHaveValue(/Built the search/)
  expect(sent).toEqual([])

  await button(page, 'Find the facts').first().click()
  await expect(page.getByText('2 facts from your CV')).toBeVisible()
  await expect(text).toHaveValue('')
  // Each request with a body: no byte of the file and no contact data.
  expect(sent).toHaveLength(1)
  expect(sent[0]).toMatch(/^PUT \/api\/practice\/cv application\/json \{"text":.*Built the search/)
  expect(sent[0]).not.toMatch(/%PDF|endobj|98765|Lake Road/)

  // The person changes, deletes and adds a fact.
  await page.getByRole('button', { name: /^Change: Built the search/ }).click()
  const fact = page.getByRole('textbox', { name: 'Fact', exact: true })
  await fact.fill('Built the search for 15000 notes')
  await button(page, 'Save the fact').click()
  await expect(page.getByText('In your words.')).toBeVisible()
  await page.getByRole('button', { name: /^Delete: Chose SQLite/ }).click()
  await expect(page.getByText('1 fact from your CV')).toBeVisible()
  await button(page, 'Add a fact to your CV').click()
  await fact.fill('Led a team of three people for one term')
  await page.getByLabel('Project or job').fill('Notes app')
  await button(page, 'Add the fact').click()
  await expect(page.getByText('2 facts from your CV')).toBeVisible()

  // Now the type opens, and a question names the own project.
  await page.getByRole('link', { name: 'Go to your interviews' }).click()
  await type(page, 'CV and project').click()
  await button(page, 'Go to the interview').click()
  await expect(page.getByRole('heading', { name: 'CV and project interview' })).toBeVisible()
  await button(page, 'Start').click()
  await expect(page.getByText(/Think of Notes app/)).toBeVisible()
  // Firefox says this about its own file picker in a test.
  expect(found.filter((one) => !one.includes('execution of microtasks'))).toEqual([])
})

const thirty = Array.from({ length: 30 }, (_, n) => [
  `Page ${n + 1}: I built one part of the notes`,
])

test('each PDF that we cannot read says why, and 30 pages still work', async ({
  page,
  context,
}) => {
  await signIn(context, 'Asha')
  await page.goto('/setup')
  const text = page.getByLabel('Text of your CV')
  await text.fill('My own words')
  const wrong: [Buffer, RegExp][] = [
    [pdf({ pages: [[], []] }), /holds only a picture of the text/],
    [pdf({ pages: [CV], isLocked: true }), /has a password/],
    [pdf({ pages: [...thirty, ['One more page']] }), /more than 30 pages/],
    [Buffer.from('%PDF-1.4\nnothing else'), /is broken/],
    [Buffer.from('Just a text'), /is not a PDF/],
  ]
  for (const [buffer, words] of wrong) {
    await choose(page, buffer)
    await expect(page.getByRole('alert')).toHaveText(words)
    await expect(text).toHaveValue('My own words')
  }
  await choose(page, pdf({ pages: thirty }))
  await expect(text).toHaveValue(/Page 1: .*Page 30: /s)
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('a repo gives facts with their files, and a question names a file', async ({
  page,
  context,
}) => {
  const found = complaints(page)
  const asked = await github(
    page,
    [{ sha: SHA }],
    [
      file('README.md'),
      file('.env'),
      file('src/store.py'),
      file('src/search.py', 1200),
      file('package-lock.json'),
    ],
  )
  await signIn(context, 'Asha')
  await page.goto('/setup')
  await page.getByLabel('Repo').fill('https://github.com/asha/notes-app')
  await page.keyboard.press('Enter')
  const files = page.getByRole('group', { name: /Files of asha\/notes-app/ })
  await expect(files.getByRole('checkbox')).toHaveCount(2)
  // Only the two calls for the list, and no file before the person agrees.
  expect(asked).toHaveLength(2)
  await files.getByText('src/store.py').click()
  await button(page, 'Send this file').click()
  await expect(page.getByText('2 facts from asha/notes-app')).toBeVisible()
  expect(asked.slice(2).map((one) => one.split(`/${SHA}/`)[1])).toEqual([
    'README.md',
    'src/search.py',
  ])
  expect(asked.join()).not.toMatch(/\.env|lock/)

  await page.goto('/practise')
  await type(page, 'CV and project').click()
  await page.locator('label').filter({ hasText: 'Full' }).click()
  await button(page, 'Go to the interview').click()
  await button(page, 'Start').click()
  // The third question goes into the code.
  for (const number of [1, 2]) {
    await expect(page.getByText(`Question ${number} of 4`)).toBeVisible()
    await button(page, 'Skip').click()
  }
  await expect(page.getByText(/Think of notes-app and its file search\.py/)).toBeVisible()
  expect(found).toEqual([])
})

test('GitHub says no: missing or private, empty, the limit, and no code', async ({
  page,
  context,
}) => {
  await signIn(context, 'Asha')
  await page.goto('/setup')
  const ask = async (words: RegExp) => {
    await page.getByLabel('Repo').fill('asha/notes')
    await button(page, 'Look at the files').click()
    await expect(page.getByText(words)).toBeVisible()
    await page.unrouteAll()
  }
  await github(page, 404)
  await ask(/does not exist, or it is private/)
  await github(page, 409)
  await ask(/no commit yet/)
  await github(page, 403)
  await ask(/60 questions in an hour .* Try again after \d/)
  await github(page, [{ sha: SHA }], [file('README.md'), file('photo.png')])
  await ask(/no file with code/)
  await github(page, [{ sha: SHA }], [file('src/store.py')], true)
  await ask(/very large. We see only a part of its files/)
})

test('a half-filled page loses nothing when another part saves', async ({ page, context }) => {
  await signIn(context, 'Asha')
  await page.goto('/setup')
  await page.getByLabel('Text of your CV').fill('Half a CV')
  await page.getByLabel('Level').selectOption('internship')
  await page.getByLabel('Job description').fill('Needs: A person who knows SQL well')
  await button(page, 'Find the facts').last().click()
  await expect(page.getByText('1 fact from the job')).toBeVisible()
  await expect(page.getByLabel('Text of your CV')).toHaveValue('Half a CV')
  await expect(page.getByLabel('Level')).toHaveValue('internship')
  await expect(page.getByText('Not saved yet.')).toBeVisible()
  await button(page, 'Save the plan').click()
  await expect(page.getByText('Saved.', { exact: true })).toBeVisible()

  await button(page, 'Delete the job').click()
  await button(page, 'Delete all of it').click()
  await expect(page.getByText('1 fact from the job')).toHaveCount(0)
  await page.reload()
  await expect(page.getByLabel('Level')).toHaveValue('internship')
  const profile = await call(context, 'GET', '/api/practice/profile')
  expect(profile).toMatchObject({ facts: [], level: 'internship', job_read_at: null })
})

test('a behavioural interview needs no setup', async ({ page, context }) => {
  await signIn(context, 'Asha')
  await page.goto('/practise')
  await type(page, 'Behavioural').click()
  await expect(page.getByRole('group', { name: 'Topics' })).toHaveCount(0)
  await button(page, 'Go to the interview').click()
  await expect(page.getByRole('heading', { name: 'Behavioural interview' })).toBeVisible()
  await button(page, 'Start').click()
  await expect(page.getByRole('textbox', { name: /answer/i })).toBeVisible()
})
