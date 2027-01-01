import { useLocation, useRouter } from '@tanstack/react-router'
import { type ReactNode, useEffect, useState } from 'react'
import { Loaded } from '../ui/Loaded'
import { useSignIn } from './session'

/** Shows a page only to a complete person. All others go to the right page and come back then.
 * This is only for the comfort: the server decides about each call by itself. */
export function PersonOnly({ children }: { children: ReactNode }) {
  const signIn = useSignIn()
  return (
    <Loaded of={signIn}>
      {({ who }) =>
        who === 'person' ? (
          children
        ) : (
          <GoBackLater to={who === 'nobody' ? '/sign-in' : '/welcome'} />
        )
      }
    </Loaded>
  )
}

/** Goes to the sign-in, and from there back to this page. */
export function GoBackLater({ to }: { to: '/sign-in' | '/welcome' }) {
  const here = useLocation({ select: ({ href }) => href })
  // The address changes while this part is still on the page. Only the first one is the way back.
  const [next] = useState(here)
  return <GoOn path={withNext(to, next)} />
}

export const withNext = (page: '/sign-in' | '/welcome', next: string | undefined) =>
  next ? `${page}?next=${encodeURIComponent(next)}` : page

/** Goes to a path of our own site, in place of this page. */
export function GoOn({ path }: { path: string }) {
  const { history } = useRouter()
  useEffect(() => history.replace(path), [history, path])
  return null
}
