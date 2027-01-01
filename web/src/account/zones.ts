/** Chrome still uses the old name for India. Both names mean the same time. */
const current = (zone: string) => (zone === 'Asia/Calcutta' ? 'Asia/Kolkata' : zone)

export const zoneOfBrowser = () => current(Intl.DateTimeFormat().resolvedOptions().timeZone)

/** All zones that the browser knows, and the saved one. */
export const zonesWith = (saved: string) =>
  [...new Set([...Intl.supportedValuesOf('timeZone').map(current), 'UTC', saved])]
    .filter(Boolean)
    .sort()
