import { expect, test } from '@playwright/test'
import { call, complaints, newLink, newTeam, signIn } from './people'

test('a stranger comes with an invite link, signs in and joins', async ({ page, browser }) => {
  const asha = await browser.newContext()
  await signIn(asha, 'Asha')
  const link = await newLink(asha, await newTeam(asha, 'Blue Kite'))
  await asha.close()
  const found = complaints(page)

  await page.goto(link)
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fjoin$/)
  await expect(page.getByText('Then you see who invites you.')).toBeVisible()
  const token = link.split('#')[1] ?? ''
  expect(page.url()).not.toContain(token)

  // GitHub and Google are another site. The token must still be there after that visit.
  await page.route('https://provider.example/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><h1>Provider</h1>' }),
  )
  await page.goto('https://provider.example/')
  await expect(page.getByRole('heading', { name: 'Provider' })).toBeVisible()
  await signIn(page.context())
  await page.goto('/sign-in?next=%2Fjoin')

  await page.getByLabel('Your name').fill('Ravi')
  await page.getByText('I am 18 or older').click()
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByText('Asha invites you to this team.')).toBeVisible()
  await page.getByRole('button', { name: 'Join the team' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Blue Kite' })).toBeVisible()
  await expect(page.getByText('You are a recruiter of this team.')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Invite a member' })).toHaveCount(0)
  expect(await page.evaluate(() => sessionStorage.getItem('member-invite'))).toBeNull()
  expect(found).toEqual([])
})

test('the second person with the same link gets a clear message', async ({ page, browser }) => {
  const [asha, ravi] = [await browser.newContext(), await browser.newContext()]
  await signIn(asha, 'Asha')
  await signIn(ravi, 'Ravi')
  const link = await newLink(asha, await newTeam(asha, 'Blue Kite'))
  const token = link.split('#')[1]
  await call(ravi, 'POST', '/api/member-invites/accept', { token })

  await signIn(page.context(), 'Mia')
  await page.goto(link)
  await expect(page.getByRole('alert')).toContainText('Somebody has already used this link.')
  await expect(page.getByRole('button', { name: 'Join the team' })).toHaveCount(0)
  await Promise.all([asha.close(), ravi.close()])
})

test('an owner makes a team and a link, and hands the team over', async ({
  page,
  context,
  browser,
}) => {
  await signIn(context, 'Asha')
  await page.goto('/teams')
  await expect(page.getByText('You are not in a team yet.')).toBeVisible()
  await page.getByLabel('Name of the team').fill('Blue Kite')
  await page.getByRole('button', { name: 'Make the team' }).click()
  await expect(page.getByText('You are the owner of this team.')).toBeVisible()

  await page.getByRole('button', { name: 'Make a link' }).click()
  const link = await page.getByLabel('The new link').inputValue()
  await expect(page.getByRole('list', { name: 'Open links' }).getByRole('listitem')).toHaveCount(1)
  const ravi = await browser.newContext()
  await signIn(ravi, 'Ravi')
  await call(ravi, 'POST', '/api/member-invites/accept', { token: link.split('#')[1] })
  await ravi.close()

  await page.reload()
  await page.getByRole('button', { name: 'Make Ravi the owner' }).click()
  await expect(page.getByText('Ravi becomes the owner.')).toBeVisible()
  await page.getByRole('button', { name: 'Make Ravi the owner' }).click()
  await expect(page.getByText('You are a recruiter of this team.')).toBeVisible()

  await page.getByRole('button', { name: 'Leave the team' }).click()
  await page.getByRole('button', { name: 'Leave the team' }).click()
  await expect(page.getByText('You are not in a team yet.')).toBeVisible()
})

test('an owner removes a member and a link, and deletes the team', async ({
  page,
  context,
  browser,
}) => {
  await signIn(context, 'Asha')
  const team = await newTeam(context, 'Blue Kite')
  const ravi = await browser.newContext()
  await signIn(ravi, 'Ravi')
  const link = await newLink(context, team)
  await call(ravi, 'POST', '/api/member-invites/accept', { token: link.split('#')[1] })
  await newLink(context, team)
  await ravi.close()

  await page.goto(`/teams/${team}`)
  await page.getByRole('button', { name: 'Remove Ravi' }).click()
  await page.getByRole('button', { name: 'Remove Ravi' }).click()
  await expect(page.getByText('Ravi', { exact: true })).toHaveCount(0)

  await page.getByRole('button', { name: /^Delete the link of/ }).click()
  await page.getByRole('button', { name: 'Delete the link' }).click()
  await expect(page.getByRole('list', { name: 'Open links' })).toHaveCount(0)

  await page.getByRole('button', { name: 'Delete the team' }).click()
  await page.getByLabel("Type 'Blue Kite' to go on").fill('Blue Kite')
  await page.getByRole('button', { name: 'Delete the team' }).click()
  await expect(page.getByText('You are not in a team yet.')).toBeVisible()
  await page.goto(`/teams/${team}`)
  await expect(page.getByRole('heading', { name: 'This team is not here' })).toBeVisible()
})

test('a question that opens takes the focus and gives it back', async ({ page, context }) => {
  await signIn(context, 'Asha')
  await page.goto('/settings')
  await page.getByRole('button', { name: 'Sign out everywhere' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Cancel' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Sign out everywhere' })).toBeFocused()
})

test('no page scrolls sideways, also with long names', async ({ page, context }) => {
  await signIn(context, 'N'.repeat(80))
  const team = await newTeam(context, 'W'.repeat(80))
  const link = await newLink(context, team)
  const pages = ['/practise', '/teams', `/teams/${team}`, '/settings', link, '/privacy', '/terms']
  for (const path of pages) {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.getByText('Loading.')).toHaveCount(0)
    for (const width of [320, 360, 375, 768, 1280]) {
      await page.setViewportSize({ width, height: 720 })
      const tooWide = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      )
      expect(tooWide, `${path} at ${width}`).toBe(0)
    }
  }
})
