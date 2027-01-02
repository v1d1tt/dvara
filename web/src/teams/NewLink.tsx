import { useState } from 'react'
import { Button } from '../ui/Button'
import { Field } from '../ui/Field'
import * as css from '../ui/Page.css'

type Props = { label: string; path: '/join' | '/i'; token: string }

/** A link with a token that nobody can see a second time. */
export function NewLink({ label, path, token }: Props) {
  const [said, setSaid] = useState('')
  // After '#', so that no server log and no other site ever gets it.
  const link = `${window.location.origin}${path}#${token}`

  async function copy() {
    try {
      await navigator.clipboard.writeText(link)
      setSaid('Copied.')
    } catch {
      setSaid('The browser did not allow it. Select the link and copy it.')
    }
  }

  return (
    <div className={css.form}>
      <Field
        label={label}
        help="Copy it now. We do not save it, so we cannot show it again."
        value={link}
        isReadOnly
        onFocus={(event) => {
          if (event.target instanceof HTMLInputElement) event.target.select()
        }}
      />
      <div className={css.actions}>
        <Button look="light" onPress={copy}>
          Copy the link
        </Button>
        <span role="status">{said}</span>
      </div>
    </div>
  )
}
