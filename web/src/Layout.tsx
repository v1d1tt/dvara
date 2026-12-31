import { Link, Outlet } from '@tanstack/react-router'
import * as css from './Layout.css'

export function Layout() {
  return (
    <>
      <header className={css.bar}>
        <Link to="/" className={css.name}>
          Dvara
        </Link>
      </header>
      <main className={css.column}>
        <Outlet />
      </main>
    </>
  )
}

export function NotFound() {
  return (
    <>
      <h1 className={css.title}>This page does not exist</h1>
      <p>
        The address may have a typing mistake.{' '}
        <Link to="/" className={css.link}>
          Go to the first page
        </Link>
      </p>
    </>
  )
}
