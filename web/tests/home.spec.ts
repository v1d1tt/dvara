import { expect, test } from '@playwright/test'
import { complaints } from './people'

test('shows the server version and that the database answers, without a complaint', async ({
  page,
}) => {
  const found = complaints(page)
  const answer = await page.goto('/')

  await expect(page.getByText(/^Version /)).toBeVisible()
  await expect(page.getByText('It answers.')).toHaveCount(2)
  await page.getByRole('button', { name: 'Check again' }).click()
  await expect(page.getByRole('button', { name: 'Check again' })).toBeEnabled()

  expect(answer?.headers()['content-security-policy']).toContain("script-src 'self'")
  expect(await page.evaluate(() => window.crossOriginIsolated)).toBe(true)
  expect(found).toEqual([])
})

test('uses the look of DESIGN.md', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toHaveCSS('font-size', '24px')
  await expect(page.locator('body')).toHaveCSS('font-size', '14.5px')
  await expect(page.locator('body')).toHaveCSS('color', 'oklch(0.38 0.028 260)')
  await expect(page.getByRole('region', { name: 'Where the work stands' })).toHaveCSS(
    'border-radius',
    '18px',
  )
  const fonts = await page.evaluate(async () => {
    await document.fonts.ready
    return [...document.fonts].map((font) => `${font.family} ${font.status}`)
  })
  expect(fonts).toEqual(['Lexend loaded'])
})

for (const width of [320, 375, 768, 1280]) {
  test(`has no sideways scrolling at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 720 })
    for (const path of ['/', '/no-such-page']) {
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      const tooWide = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      )
      expect(tooWide, path).toBe(0)
    }
  })
}

test('works with the keyboard and shows the focus', async ({ page, browserName }) => {
  await page.goto('/')
  const button = page.getByRole('button', { name: 'Check again' })
  await expect(button).toBeEnabled()
  await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible()
  // Safari goes to links only with Option + Tab.
  await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab')
  await expect(page.getByRole('link', { name: 'Dvara' })).toBeFocused()
  await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab')
  await expect(page.getByRole('link', { name: 'Sign in' })).toBeFocused()
  await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab')
  await expect(page.getByRole('link', { name: 'Practise an interview' })).toBeFocused()
  await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab')
  await expect(button).toBeFocused()
  await expect(button).toHaveCSS('outline-width', '2px')
})

test('an unknown address says so and leads back', async ({ page }) => {
  await page.goto('/no-such-page')
  await expect(page.getByRole('heading', { name: 'This page does not exist' })).toBeVisible()
  await page.getByRole('link', { name: 'Go to the first page' }).click()
  await expect(page.getByText(/^Version /)).toBeVisible()
})
