import { expect, type Locator, type Page } from '@playwright/test'
import { call, complaints, newLink, newTeam, signIn, test } from './people'

// The AI services are made up, see server/tests/fake_ai_server.py.

const JOB = 'We need a developer for our web shop. You build the order system.'

/** Presses Tab, or Shift and Tab, until the element has the focus, as a person without a mouse
 * does. */
async function tabTo(page: Page, target: Locator) {
  await expect(target).toBeVisible()
  // WebKit on a Mac leaves buttons and links out of Tab, and takes them with Alt.
  const tab = page.context().browser()?.browserType().name() === 'webkit' ? 'Alt+Tab' : 'Tab'
  for (let i = 0; i < 150; i++) {
    const where = await target.evaluate((element) => {
      if (element === document.activeElement) return 'there'
      const active = document.activeElement ?? document.body
      const isBefore = active.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_PRECEDING
      return active !== document.body && isBefore ? 'before' : 'after'
    })
    if (where === 'there') return
    await page.keyboard.press(where === 'before' ? `Shift+${tab}` : tab)
  }
  throw new Error(`Tab does not reach ${target}`)
}

async function press(page: Page, target: Locator, key = 'Enter') {
  await tabTo(page, target)
  await page.keyboard.press(key)
}

test('a member makes an opening and a guide with the keyboard only', async ({ page, context }) => {
  await signIn(context, 'Asha')
  const team = await newTeam(context, 'Blue Kite')
  const found = complaints(page)
  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: true })

  await page.goto(`/teams/${team}/openings`)
  await expect(page.getByRole('heading', { level: 1, name: 'Openings of Blue Kite' })).toBeVisible()
  await tabTo(page, page.getByLabel('Title of the job'))
  await page.keyboard.type('Backend developer')
  await tabTo(page, page.getByLabel('Job description'))
  await page.keyboard.type(JOB)
  await tabTo(page, page.getByLabel('Ask the candidate for a camera check'))
  await page.keyboard.press('Space')
  await press(page, button('Make the opening'))

  await expect(page.getByRole('heading', { level: 1, name: 'Backend developer' })).toBeVisible()
  await expect(page.getByText('Add a skill with a question.')).toBeVisible()
  await press(page, button('Draft the guide'))
  await expect(page.getByText('Here is a draft.')).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Skill 1' })).toBeFocused()
  await press(page, button('Save the guide'))
  await expect(page.getByText('Ready: an interview can use this guide.')).toBeVisible()
  await expect(page.getByText('Expected time: 13 of 60 minutes. 2 of 8 questions.')).toBeVisible()

  // Open a question, change it, and see what a score means.
  const first = page.getByRole('button', { name: /^Question 1: What is an index\?/ })
  await press(page, first)
  await expect(first).toHaveAttribute('aria-expanded', 'true')
  await tabTo(page, page.getByLabel('The question', { exact: true }))
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('How old are you?')
  await press(page, page.getByText('What a score from 0 to 5 means here'))
  await expect(page.getByRole('rowheader', { name: '5 of 5' })).toBeVisible()

  // Move the skill down: the focus stays with it.
  await press(page, button('Move skill 1 down'))
  await expect(page.getByRole('textbox', { name: 'Skill 2' })).toHaveValue('Databases')
  await expect(button('Move skill 2 up')).toBeFocused()
  await expect(page.getByRole('status').filter({ hasText: 'now skill 2 of 2' })).toBeVisible()

  // Add a skill: the focus goes to its name.
  await press(page, button('Add a skill'))
  await expect(page.getByRole('textbox', { name: 'Skill 3' })).toBeFocused()
  await page.keyboard.type('Testing')
  await press(page, button('Add a question to skill 3'))
  await expect(page.getByLabel('The question', { exact: true }).last()).toBeFocused()

  // Remove the new skill, and bring it back.
  await press(page, button('Remove skill 3'))
  await expect(button('Undo')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('textbox', { name: 'Skill 3' })).toHaveValue('Testing')
  await expect(page.getByRole('textbox', { name: 'Skill 3' })).toBeFocused()
  await press(page, button('Remove skill 3'))

  await press(page, button('Save the guide'))
  await expect(page.getByText('Saved.')).toBeVisible()
  await expect(
    page.getByText('Skill 2, question 1: This asks about age.', { exact: false }),
  ).toBeHidden()
  await expect(
    page.getByRole('button', { name: /^Databases, question 1: This asks about age\./ }),
  ).toBeVisible()

  await page.reload()
  await expect(page.getByRole('textbox', { name: 'Skill 2' })).toHaveValue('Databases')
  await expect(page.getByRole('textbox', { name: 'Skill 3' })).toHaveCount(0)
  expect(found).toEqual([])
})

test('two members never overwrite each other without a word', async ({
  page,
  context,
  browser,
}) => {
  await signIn(context, 'Asha')
  const team = await newTeam(context, 'Blue Kite')
  const ravi = await browser.newContext()
  await signIn(ravi, 'Ravi')
  const token = (await newLink(context, team)).split('#')[1]
  await call(ravi, 'POST', '/api/member-invites/accept', { token })
  const { id } = await call(context, 'POST', `/api/teams/${team}/openings`, {
    key: crypto.randomUUID(),
    title: 'Designer',
  })

  const other = await ravi.newPage()
  await page.goto(`/openings/${id}`)
  await other.goto(`/openings/${id}`)
  for (const [view, skill] of [
    [page, 'Layout'],
    [other, 'Research'],
  ] as const) {
    await view.getByRole('button', { name: 'Add a skill', exact: true }).click()
    await view.getByRole('textbox', { name: 'Skill 1' }).fill(skill)
  }
  await page.getByRole('button', { name: 'Save the guide' }).click()
  await expect(page.getByText('Saved.')).toBeVisible()

  await other.getByRole('button', { name: 'Save the guide' }).click()
  await expect(other.getByRole('alert')).toContainText('Asha saved this guide')
  await expect(other.getByRole('textbox', { name: 'Skill 1' })).toHaveValue('Research')
  await other.getByRole('button', { name: 'Take theirs' }).click()
  await expect(other.getByRole('textbox', { name: 'Skill 1' })).toHaveValue('Layout')
  await other.getByRole('button', { name: 'Bring back my text' }).click()
  await expect(other.getByRole('textbox', { name: 'Skill 1' })).toHaveValue('Research')

  // Ravi saves now, and Asha, who is behind, keeps her own.
  await other.getByRole('button', { name: 'Save the guide' }).click()
  await expect(other.getByText('Saved.')).toBeVisible()
  await page.getByRole('textbox', { name: 'Skill 1' }).fill('Layout and colour')
  // The news of the first save is old now.
  await expect(page.getByText('Saved.')).toBeHidden()
  await page.getByRole('button', { name: 'Save the guide' }).click()
  await expect(page.getByRole('alert')).toContainText('Ravi saved this guide')
  await page.getByRole('button', { name: 'Keep mine and save' }).click()
  await expect(page.getByText('Saved.')).toBeVisible()
  await page.reload()
  await expect(page.getByRole('textbox', { name: 'Skill 1' })).toHaveValue('Layout and colour')
  await ravi.close()
})

test('leaving with text that is not saved asks first, and the opening can be copied and deleted', async ({
  page,
  context,
}) => {
  await signIn(context, 'Asha')
  const team = await newTeam(context, 'Blue Kite')
  const { id } = await call(context, 'POST', `/api/teams/${team}/openings`, {
    key: crypto.randomUUID(),
    title: 'Designer',
    description: 'There is no job here.',
  })
  await page.goto(`/openings/${id}`)
  await page.getByRole('button', { name: 'Draft the guide' }).click()
  await expect(page.getByRole('alert')).toContainText('does not look like a job description')

  await page.getByLabel('What happens next').fill('We write.')
  page.once('dialog', (dialog) => dialog.dismiss())
  await page.getByRole('link', { name: 'All openings of Blue Kite' }).click()
  await expect(page.getByLabel('What happens next')).toHaveValue('We write.')
  await page.getByRole('button', { name: 'Save the texts' }).click()
  await expect(page.getByText('Saved.')).toBeVisible()

  await page.getByRole('button', { name: 'Close the opening' }).click()
  await expect(page.getByRole('button', { name: 'Open it again' })).toBeVisible()
  await page.getByRole('button', { name: 'Copy the opening' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Designer (copy)' })).toBeVisible()
  await expect(page.getByLabel('What happens next')).toHaveValue('We write.')

  await page.getByRole('button', { name: 'Delete the opening' }).click()
  await page.getByLabel("Type 'Designer (copy)' to go on").fill('Designer (copy)')
  await page.getByRole('button', { name: 'Delete the opening' }).click()
  await expect(page.getByRole('link', { name: 'Designer', exact: true })).toBeVisible()
  await expect(page.getByText('Closed, no candidates yet')).toBeVisible()
})

test('the pages of a team fit on a small phone', async ({ page, context }) => {
  await signIn(context, 'Asha')
  const team = await newTeam(context, 'A team with a rather long name that has to wrap')
  const { id } = await call(context, 'POST', `/api/teams/${team}/openings`, {
    key: crypto.randomUUID(),
    title: 'Software engineer for the order system of the web shop',
    description: JOB,
  })
  await page.setViewportSize({ width: 320, height: 640 })
  for (const path of [`/teams/${team}/openings`, `/openings/${id}`]) {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    if (path.startsWith('/openings')) {
      await page.getByRole('button', { name: 'Add a skill', exact: true }).click()
      await page.getByRole('button', { name: 'Add one of our cards to skill 1' }).click()
      await expect(page.getByText('Public: a candidate can read this question')).toBeVisible()
      await page.getByRole('button', { name: 'Add this card' }).click()
    }
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(wide, path).toBeLessThanOrEqual(0)
  }
})
