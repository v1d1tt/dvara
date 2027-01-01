import { expect } from '@playwright/test'
import { call, complaints, signIn, test } from './people'

test('privacy and terms open without a sign-in, and the sign-in page links to both', async ({
  page,
}) => {
  const found = complaints(page)
  for (const name of ['privacy page', 'terms']) {
    await page.goto('/sign-in')
    await page.getByRole('main').getByRole('link', { name }).click()
    const title = name === 'terms' ? 'Terms' : 'Privacy'
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible()
    await expect(page).toHaveTitle(`${title} - Dvara`)
  }
  expect(found).toEqual([])
})

test('the built page has no test sign-in', async ({ page }) => {
  await page.goto('/sign-in')
  await expect(page.getByRole('button', { name: 'Sign in with GitHub' })).toBeVisible()
  await expect(page.getByText('Only on this computer')).toHaveCount(0)
})

test('the sign-in says which account to use when the email is known already', async ({ page }) => {
  await page.goto('/sign-in?error=email_taken_github&error_process=login')
  await expect(page.getByRole('alert')).toContainText('Sign in with GitHub.')
})

test('a first sign-in asks for a name and the age, then goes on to the wanted page', async ({
  page,
  context,
}) => {
  await signIn(context)
  await page.goto('/settings')
  await expect(page).toHaveURL(/\/welcome\?next=/)
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByText('Write the name that others can call you.')).toBeVisible()
  await expect(page.getByText('You can use Dvara when you are 18 or older.')).toBeVisible()

  await page.getByLabel('Your name').fill('Asha Rao')
  await page.getByText('I am 18 or older').click()
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible()
  await expect(page.getByLabel('Your name')).toHaveValue('Asha Rao')
})

test('the settings save a name and a time zone', async ({ page, context }) => {
  await signIn(context, 'Asha')
  await page.goto('/settings')
  await page.getByLabel('Your name').fill('Asha Rao')
  await page.getByLabel('Time zone').selectOption('Asia/Kolkata')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Saved.')).toBeVisible()
  await page.reload()
  await expect(page.getByLabel('Your name')).toHaveValue('Asha Rao')
  await expect(page.getByLabel('Time zone')).toHaveValue('Asia/Kolkata')
})

test('after the sign-out nothing of the person stays', async ({ page, context }) => {
  const email = await signIn(context, 'Asha')
  await page.goto('/settings')
  await expect(page.getByText(email)).toBeVisible()
  await page.getByRole('button', { name: 'Sign out', exact: true }).click()
  await expect(page.getByRole('link', { name: 'Sign in', exact: true })).toBeVisible()
  await page.goto('/settings')
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fsettings$/)
  await expect(page.getByText(email)).toHaveCount(0)
})

test('a sign-in that ended leads to the sign-in page and back', async ({ page, context }) => {
  await signIn(context, 'Asha')
  await page.goto('/')
  await expect(page.getByRole('link', { name: 'Teams' })).toBeVisible()
  // Another browser ends it. This page does not know it yet.
  await call(context, 'DELETE', '/api/me/sessions')
  await page.getByRole('link', { name: 'Teams' }).click()
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fteams$/)
  await signIn(context, 'Asha')
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Your teams' })).toBeVisible()
})

test('the page never follows a way back to another site', async ({ page, context }) => {
  await signIn(context, 'Asha')
  for (const next of ['//example.com/a', 'https://example.com', '/\\example.com', 'javascript:1']) {
    await page.goto(`/sign-in?next=${encodeURIComponent(next)}`)
    await expect(page.getByRole('heading', { level: 1, name: 'Practise' })).toBeVisible()
    expect(new URL(page.url()).pathname, next).toBe('/practise')
  }
})

test('deleting the account needs the typed word', async ({ page, context }) => {
  await signIn(context, 'Asha')
  await page.goto('/settings')
  const button = page.getByRole('button', { name: 'Delete my account' })
  await button.click()
  await expect(page.getByLabel(/^Type 'delete'/)).toBeFocused()
  await page.keyboard.type('no')
  await button.click()
  await expect(page.getByText("Type exactly 'delete'.")).toBeVisible()
  await page.getByLabel(/^Type 'delete'/).fill('delete')
  await button.click()
  await expect(page.getByRole('link', { name: 'Sign in', exact: true })).toBeVisible()
  expect((await context.request.get('/api/me')).status()).toBe(401)
})

test('without a connection the typed text stays and a second try works', async ({
  page,
  context,
}) => {
  await signIn(context, 'Asha')
  await page.goto('/settings')
  await page.getByLabel('Your name').fill('Asha Rao')
  await page.route('**/api/me', (route) => route.abort())
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('alert')).toHaveText(
    'No answer. Check your connection and try again.',
  )
  await expect(page.getByLabel('Your name')).toHaveValue('Asha Rao')
  await page.unroute('**/api/me')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Saved.')).toBeVisible()
})

test('the policy header lets the sign-in form go to GitHub and Google', async ({ page }) => {
  const answer = await page.goto('/sign-in')
  expect(answer?.headers()['content-security-policy']).toContain(
    "form-action 'self' https://github.com https://accounts.google.com;",
  )
})

test('the settings add and remove a way to sign in, but never the last one', async ({
  page,
  context,
}) => {
  await signIn(context, 'Asha')
  const both = [
    { way: 'github', label: 'asha' },
    { way: 'google', label: 'asha@example.com' },
  ]
  let mine = both
  const me = { email: 'asha@example.com', name: 'Asha', time_zone: 'UTC', is_adult: true }
  await page.route('**/api/sign-in', (route) => {
    const ways = both.map(({ way }) => ({ way, ready: true }))
    return route.fulfill({ json: { who: 'person', ways } })
  })
  await page.route(/\/api\/me(\/sign-ins\/google)?$/, (route) => {
    if (route.request().method() === 'DELETE') mine = both.slice(0, 1)
    return route.fulfill({ json: { ...me, is_complete: true, sign_ins: mine } })
  })
  await page.goto('/settings')
  await page.getByRole('button', { name: 'Remove Google' }).click()
  await page.getByRole('button', { name: 'Remove Google' }).click()
  await expect(page.getByRole('button', { name: 'Add Google' })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Remove/ })).toHaveCount(0)
})
