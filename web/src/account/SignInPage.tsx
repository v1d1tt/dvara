import { getRouteApi, Link } from '@tanstack/react-router'
import { lazy, Suspense } from 'react'
import { signInProblem } from '../api/words'
import { Loaded } from '../ui/Loaded'
import { PageTitle, Sheet } from '../ui/Page'
import * as css from '../ui/Page.css'
import { GoOn, withNext } from './Gate'
import { ProviderButton, wayNames } from './ProviderButton'
import { ownPath, START, useSignIn } from './session'

// A sign-in without a provider, for a computer. A build for the live site leaves it out, and the
// server has no route for it there.
const TestSignIn = import.meta.env.DEV ? lazy(() => import('./TestSignIn')) : null

export function SignInPage() {
  const { next, error } = getRouteApi('/sign-in').useSearch()
  const path = ownPath(next)
  const signIn = useSignIn()

  return (
    <>
      <PageTitle
        note={
          path === '/join'
            ? 'Sign in first. Then you see who invites you.'
            : 'Use an account that you already have. Dvara has no passwords.'
        }
      >
        Sign in
      </PageTitle>
      <Loaded of={signIn}>
        {({ who, ways }) =>
          who === 'person' ? (
            <GoOn path={path ?? START} />
          ) : who === 'newcomer' ? (
            <GoOn path={withNext('/welcome', path)} />
          ) : (
            <Sheet>
              {error && (
                <p role="alert" className={css.problem}>
                  {signInProblem(error)}
                </p>
              )}
              <ul className={css.rows}>
                {ways.map(({ way, ready }) => (
                  <li key={way} className={css.row}>
                    <ProviderButton
                      way={way}
                      process="login"
                      back={withNext('/sign-in', path)}
                      isDisabled={!ready}
                    >
                      {`Sign in with ${wayNames[way]}`}
                    </ProviderButton>
                    {!ready && <span className={css.small}>Not ready yet</span>}
                  </li>
                ))}
              </ul>
              {ways.every(({ ready }) => !ready) && (
                <p>Nobody can sign in at the moment. Come back in a few days.</p>
              )}
              <p className={css.small}>
                We get your name and your email address, and we never post anything. Read the{' '}
                <Link to="/privacy" className={css.link}>
                  privacy page
                </Link>{' '}
                and the{' '}
                <Link to="/terms" className={css.link}>
                  terms
                </Link>
                .
              </p>
            </Sheet>
          )
        }
      </Loaded>
      {TestSignIn && (
        <Suspense>
          <TestSignIn />
        </Suspense>
      )}
    </>
  )
}
