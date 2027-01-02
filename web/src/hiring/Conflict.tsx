import { type ReactNode, useEffect, useRef } from 'react'
import { momentOf } from '../teams/queries'
import { Button } from '../ui/Button'
import * as page from '../ui/Page.css'

type Props = {
  /** What they saved, for example 'the guide'. */
  what: string
  by: string | null
  at: string | null
  take: () => void
  keep: () => void
  isPending: boolean
  children?: ReactNode
}

/** Somebody else saved first. Nothing is overwritten until the member chooses. */
export function Conflict({ what, by, at, take, keep, isPending, children }: Props) {
  const heading = useRef<HTMLParagraphElement>(null)
  useEffect(() => heading.current?.focus(), [])
  return (
    <div className={page.ask}>
      <p ref={heading} tabIndex={-1} role="alert" className={page.strong}>
        {by ?? 'Somebody who left'} saved {what} {at && `on ${momentOf(at)}`}, after you opened it.
        Nothing of yours is saved yet.
      </p>
      {children}
      <div className={page.actions}>
        <Button look="light" onPress={take}>
          Take theirs
        </Button>
        <Button look="light" isPending={isPending} onPress={keep}>
          Keep mine and save
        </Button>
      </div>
    </div>
  )
}
