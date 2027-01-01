import { type ReactNode, useEffect, useId } from 'react'
import * as css from './Page.css'

/** The name in the tab of the browser. */
export function useTitle(name: string) {
  useEffect(() => {
    const before = document.title
    document.title = `${name} - Dvara`
    return () => {
      document.title = before
    }
  }, [name])
}

/** The name of the page, in the tab of the browser too. */
export function PageTitle({ children, note }: { children: string; note?: ReactNode }) {
  useTitle(children)
  return (
    <div className={css.head}>
      <h1 className={css.title}>{children}</h1>
      {note && <p className={css.note}>{note}</p>}
    </div>
  )
}

/** A white sheet with a heading. */
export function Sheet({ title, children }: { title?: string; children: ReactNode }) {
  const id = useId()
  if (!title) return <div className={css.sheet}>{children}</div>
  return (
    <section className={css.sheet} aria-labelledby={id}>
      <h2 id={id} className={css.sheetTitle}>
        {title}
      </h2>
      {children}
    </section>
  )
}
