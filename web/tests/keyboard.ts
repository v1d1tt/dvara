import { expect, type Locator, type Page } from '@playwright/test'

/** Presses Tab, or Shift and Tab, until the element has the focus, as a person without a mouse
 * does. */
export async function tabTo(page: Page, target: Locator) {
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

export async function press(page: Page, target: Locator, key = 'Enter') {
  await tabTo(page, target)
  await page.keyboard.press(key)
}
