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

type SheetProps = {
  title?: string
  /** For a link to this sheet. */
  id?: string
  children: ReactNode
}

/** A white sheet with a heading. */
export function Sheet({ title, id, children }: SheetProps) {
  const titleId = useId()
  if (!title) return <div className={css.sheet}>{children}</div>
  return (
    <section id={id} className={css.sheet} aria-labelledby={titleId}>
      <h2 id={titleId} className={css.sheetTitle}>
        {title}
      </h2>
      {children}
    </section>
  )
}
