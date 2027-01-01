import { type ReactNode, useEffect, useRef, useState } from 'react'
import { Button } from './Button'
import { Wrong } from './Loaded'
import * as css from './Page.css'

type Props = {
  /** The first button, for example 'Remove'. */
  label: string
  /** For a screen reader when several buttons have the same label: 'Remove Ravi'. */
  name?: string
  /** What happens then, in one or two sentences. */
  question: ReactNode
  /** The second button. It says what it does, never only 'Yes'. */
  yes: string
  run: () => void
  isPending: boolean
  error: unknown
}

/** A button that asks once more, in the same place. */
export function Confirm({ label, name, question, yes, run, isPending, error }: Props) {
  const [isOpen, setOpen] = useState(false)
  const first = useRef<HTMLButtonElement>(null)
  const second = useRef<HTMLButtonElement>(null)
  const wasOpen = useRef(false)

  // The pressed button goes away, so the focus moves to the one that takes its place.
  useEffect(() => {
    if (isOpen) second.current?.focus()
    else if (wasOpen.current) first.current?.focus()
    wasOpen.current = isOpen
  }, [isOpen])

  if (!isOpen) {
    return (
      <Button ref={first} look="light" aria-label={name ?? label} onPress={() => setOpen(true)}>
        {label}
      </Button>
    )
  }
  return (
    <div className={css.ask}>
      <p>{question}</p>
      <div className={css.actions}>
        <Button ref={second} look="light" onPress={() => setOpen(false)}>
          Cancel
        </Button>
        <Button look="light" isPending={isPending} onPress={run}>
          {yes}
        </Button>
      </div>
      <Wrong error={error} />
    </div>
  )
}
