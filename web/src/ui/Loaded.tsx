import type { UseQueryResult } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { wordsFor } from '../api/words'
import { Button } from './Button'
import { Sheet } from './Page'
import * as css from './Page.css'

type Props<T> = { of: UseQueryResult<T>; children: (data: T) => ReactNode }

/** Shows data, or says that it is on the way, or what went wrong with a way to try again. */
export function Loaded<T>({ of: query, children }: Props<T>) {
  if (query.data !== undefined) return children(query.data)
  if (query.isError && !query.isFetching) {
    return (
      <Sheet>
        <Wrong error={query.error} />
        <div className={css.actions}>
          <Button look="light" onPress={() => query.refetch()}>
            Try again
          </Button>
        </div>
      </Sheet>
    )
  }
  return (
    <Sheet>
      <p role="status">Loading. The first answer can take some seconds.</p>
    </Sheet>
  )
}

/** What went wrong with a call. A screen reader says it at once. */
export function Wrong({ error }: { error: unknown }) {
  if (!error) return null
  return (
    <p role="alert" className={css.problem}>
      {wordsFor(error)}
    </p>
  )
}
