import { type FormEvent, useEffect, useRef, useState } from 'react'
import { Button } from './Button'
import { Field } from './Field'
import { Wrong } from './Loaded'
import * as css from './Page.css'

type Props = {
  label: string
  /** What is lost. */
  lost: string
  /** What the person must type. */
  word: string
  value: string
  onChange: (value: string) => void
  run: () => void
  isPending: boolean
  error: unknown
}

/** For something that nobody can bring back: says what is lost and asks for a typed word. */
export function TypeToDelete({ label, lost, word, value, onChange, ...call }: Props) {
  const [isOpen, setOpen] = useState(false)
  const [wasSent, setSent] = useState(false)
  const first = useRef<HTMLButtonElement>(null)
  const wasOpen = useRef(false)
  useEffect(() => {
    if (!isOpen && wasOpen.current) first.current?.focus()
    wasOpen.current = isOpen
  }, [isOpen])

  if (!isOpen) {
    return (
      <Button ref={first} look="light" onPress={() => setOpen(true)}>
        {label}
      </Button>
    )
  }
  const fits = value.trim() === word

  function send(event: FormEvent) {
    event.preventDefault()
    setSent(true)
    if (fits) call.run()
  }

  return (
    <form onSubmit={send} className={css.ask} noValidate>
      <p>{lost}</p>
      <Field
        autoFocus
        label={`Type '${word}' to go on`}
        value={value}
        onChange={onChange}
        autoComplete="off"
        problem={wasSent && !fits ? `Type exactly '${word}'.` : undefined}
      />
      <div className={css.actions}>
        <Button
          look="light"
          onPress={() => {
            onChange('')
            setSent(false)
            setOpen(false)
          }}
        >
          Cancel
        </Button>
        <Button look="light" type="submit" isPending={call.isPending}>
          {label}
        </Button>
      </div>
      <Wrong error={call.error} />
    </form>
  )
}
