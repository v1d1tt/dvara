/** A time of day, in the zone of the person or else of the browser. */
export function timeOf(when: string | number, zone?: string): string {
  const look = { hour: '2-digit', minute: '2-digit' } as const
  return new Intl.DateTimeFormat('en-GB', { ...look, ...(zone && { timeZone: zone }) }).format(
    new Date(when),
  )
}
