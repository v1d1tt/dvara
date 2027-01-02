/** Finds the contact data in a CV by fixed rules, so that the person can take it out before the
 * text goes to the server. An interview does not need it. */

const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g
const PHONE = /\+?\(?\d[\d ().-]{8,18}\d/g
const YEAR = /^(?:19|20)\d\d$/
const STREET =
  /\b(?:street|st|road|rd|lane|avenue|ave|nagar|colony|sector|marg|flat|house|apartments?|apt|block|floor|district|pin ?code|p\.?o\.? box)\b/i
const LABEL = /^(?:permanent |current |home |postal )?address\b ?:?/i
/** An address stands at the top of a CV. Further down, 'Sector 5' can be part of a project. */
const TOP_LINES = 12

function phones(text: string): string[] {
  return (text.match(PHONE) ?? []).filter((found) => {
    const digits = found.replace(/\D/g, '')
    // '2021 - 2023 2024' has as many digits as a number.
    const onlyYears = (found.match(/\d+/g) ?? []).every((part) => YEAR.test(part))
    return digits.length >= 10 && digits.length <= 14 && !onlyYears
  })
}

function addresses(text: string): string[] {
  const lines = text.split('\n').filter((line) => line.trim())
  return lines.filter((line, index) => {
    if (LABEL.test(line.trim())) return true
    const hasCode = /\b\d{3} ?\d{3}\s*(?:$|[,.|(])/.test(line)
    const isPlace = /\d/.test(line) && (STREET.test(line) || hasCode) && line.includes(',')
    return index < TOP_LINES && line.length < 160 && isPlace
  })
}

export function contactsIn(text: string): string[] {
  const emails = text.match(EMAIL) ?? []
  return [...new Set([...emails, ...phones(text), ...addresses(text)].map((one) => one.trim()))]
}

export function withoutContacts(text: string): string {
  let left = text
  // The longest first: an address line can hold a phone number.
  for (const one of contactsIn(text).sort((a, b) => b.length - a.length)) {
    left = left.replaceAll(one, '')
  }
  return left
    .replace(/^[ |,;:•·-]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}
