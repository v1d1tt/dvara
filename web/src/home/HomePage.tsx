import { type UseQueryResult, useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { api, dataOf } from '../api/client'
import { Button } from '../ui/Button'
import { link } from '../ui/Page.css'
import * as css from './HomePage.css'

const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' })

export function HomePage() {
  const server = useQuery({
    queryKey: ['health'],
    queryFn: ({ signal }) => dataOf(api.GET('/api/health', { signal })),
  })
  const database = useQuery({
    queryKey: ['health', 'database'],
    queryFn: ({ signal }) => dataOf(api.GET('/api/health/database', { signal })),
  })
  const asking = server.isFetching || database.isFetching

  return (
    <>
      <div className={css.intro}>
        <h1 className={css.title}>An interviewer that shows the words behind each score</h1>
        <p className={css.lead}>
          Dvara asks a question, listens, and asks again about what you said. At the end, each score
          stands next to the exact sentences that it comes from. It is for students who practise and
          for small teams that hire.
        </p>
      </div>
      <section className={css.card} aria-labelledby="state">
        <h2 id="state" className={css.cardName}>
          Where the work stands
        </h2>
        <p className={css.sentence}>
          You can practise now: an interview about concepts, with typed answers and follow-up
          questions. Voice, coding and the report with scores do not exist yet.
        </p>
        <p className={css.way}>
          <Link to="/practise" className={link}>
            Practise an interview
          </Link>
        </p>
        <div className={css.slip}>
          <dl aria-live="polite" aria-busy={asking}>
            <Row name="Server" of={server}>
              {({ version }) => (
                <>
                  It answers. <small className={css.detail}>Version {version}</small>
                </>
              )}
            </Row>
            <Row name="Database" of={database}>
              {({ answers, checked_at }) => (
                <>
                  {answers ? (
                    'It answers.'
                  ) : (
                    <span className={css.problem}>It does not answer. Try again in a minute.</span>
                  )}{' '}
                  <small className={css.detail}>
                    Checked at {clock.format(new Date(checked_at))}
                  </small>
                </>
              )}
            </Row>
          </dl>
          <div className={css.actions}>
            <Button
              look="light"
              isPending={asking}
              onPress={() => {
                server.refetch()
                database.refetch()
              }}
            >
              {asking ? 'Checking' : 'Check again'}
            </Button>
          </div>
        </div>
      </section>
    </>
  )
}

type RowProps<T> = { name: string; of: UseQueryResult<T>; children: (data: T) => ReactNode }

function Row<T>({ name, of: { data, isError }, children }: RowProps<T>) {
  return (
    <div className={css.row}>
      <dt className={css.rowName}>{name}</dt>
      <dd>
        {isError ? (
          <span className={css.problem}>No answer. Check your connection and try again.</span>
        ) : data === undefined ? (
          'Asking. The first answer can take some seconds.'
        ) : (
          children(data)
        )}
      </dd>
    </div>
  )
}
