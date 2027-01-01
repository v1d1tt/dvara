import { type ReactNode, useEffect, useId } from 'react'
import * as css from './Page.css'

/** The name of the page, in the tab of the browser too. */
export function PageTitle({ children, note }: { children: string; note?: ReactNode }) {
  useEffect(() => {
    const before = document.title
    document.title = `${children} - Dvara`
    return () => {
      document.title = before
    }
  }, [children])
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
