import { Link, Outlet, useMatch } from '@tanstack/react-router'
import { useSignIn } from './account/session'
import * as css from './Layout.css'
import { Button } from './ui/Button'
import { PageTitle, Sheet } from './ui/Page'
import { link } from './ui/Page.css'

export function Layout() {
  // The room has its own bar with the time, and nothing else that could take the eye.
  const room = useMatch({ from: '/interviews/$interview', shouldThrow: false })
  const candidate = useMatch({ from: '/i', shouldThrow: false })
  // Nobody asks here who is signed in. That call and the first one of a candidate would both set the
  // cookie against forged calls, and the second value makes the first one wrong.
  return room || candidate ? <Outlet /> : <Frame />
}

function Frame() {
  const who = useSignIn().data?.who
  return (
    <div className={css.page}>
      <header className={css.bar}>
        <Link to="/" className={css.name}>
          Dvara
        </Link>
        {who && (
          <nav aria-label="Main" className={css.nav}>
            {who === 'person' && (
              <>
                <Link to="/practise" className={css.navLink}>
                  Practise
                </Link>
                <Link to="/teams" className={css.navLink}>
                  Teams
                </Link>
                <Link to="/settings" className={css.navLink}>
                  Settings
                </Link>
              </>
            )}
            {who === 'newcomer' && (
              <Link to="/welcome" className={css.navLink}>
                Finish sign-in
              </Link>
            )}
            {who === 'nobody' && (
              <Link to="/sign-in" className={css.navLink}>
                Sign in
              </Link>
            )}
          </nav>
        )}
      </header>
      <main className={css.column}>
        <Outlet />
      </main>
      <footer className={css.footer}>
        <Link to="/privacy" className={css.footerLink}>
          Privacy
        </Link>
        <Link to="/terms" className={css.footerLink}>
          Terms
        </Link>
        <Link to="/status" className={css.footerLink}>
          Status
        </Link>
        <Link to="/licences" className={css.footerLink}>
          Licences
        </Link>
      </footer>
    </div>
  )
}

export function NotFound() {
  return (
    <>
      <PageTitle>This page does not exist</PageTitle>
      <p>
        The address may have a typing mistake.{' '}
        <Link to="/" className={link}>
          Go to the first page
        </Link>
      </p>
    </>
  )
}

/** For a mistake in our own code: a sentence and a way out in place of an empty page. */
export function Broken() {
  return (
    <>
      <PageTitle>This page broke</PageTitle>
      <Sheet>
        <p>The mistake is ours. Reload the page and try again.</p>
        <div>
          <Button look="light" onPress={() => window.location.reload()}>
            Reload
          </Button>
        </div>
      </Sheet>
    </>
  )
}
