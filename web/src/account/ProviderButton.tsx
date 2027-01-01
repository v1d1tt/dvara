import { useState } from 'react'
import { csrfToken } from '../api/client'
import { Button } from '../ui/Button'

export const wayNames = { github: 'GitHub', google: 'Google' } as const
export type Way = keyof typeof wayNames

type Props = {
  way: Way
  /** `login` to sign in, `connect` to add a second way to the own account. */
  process: 'login' | 'connect'
  /** The page that opens after the visit at the provider. */
  back: string
  children: string
  isDisabled?: boolean
}

/** A normal form, because the browser leaves our site here. The server sends it to the provider. */
export function ProviderButton({ way, process, back, children, isDisabled }: Props) {
  const [isLeaving, setLeaving] = useState(false)
  return (
    <form
      method="post"
      action="/_allauth/browser/v1/auth/provider/redirect"
      onSubmit={(event) => {
        // The value can be newer than this page, so it is read at the last moment.
        const field = event.currentTarget.elements.namedItem('csrfmiddlewaretoken')
        if (field instanceof HTMLInputElement) field.value = csrfToken()
        setLeaving(true)
        // After 'back' the browser can show this page again as it was.
        window.addEventListener('pageshow', () => setLeaving(false), { once: true })
      }}
    >
      <input type="hidden" name="csrfmiddlewaretoken" />
      <input type="hidden" name="provider" value={way} />
      <input type="hidden" name="process" value={process} />
      <input type="hidden" name="callback_url" value={back} />
      <Button look="light" type="submit" isPending={isLeaving} isDisabled={isDisabled ?? false}>
        {children}
      </Button>
    </form>
  )
}
