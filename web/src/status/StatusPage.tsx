import { type UseQueryResult, useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { api, dataOf } from '../api/client'
import type { components } from '../api/schema'
import { momentOf } from '../teams/queries'
import { Button } from '../ui/Button'
import { timeOf } from '../ui/clock'
import { PageTitle, Sheet } from '../ui/Page'
import * as page from '../ui/Page.css'
import * as css from './StatusPage.css'

type Job = components['schemas']['JobHealth']

const jobs: Record<Job['job'], string> = {
  judge: 'Reads answers',
  interviewer: 'Writes questions',
  listener: 'Turns speech into text',
}
const states: Record<Job['state'], string> = {
  works: 'It works.',
  backup: 'The first model is down. Its backup works.',
  down: 'No model answers now. A sent answer stays saved, and you can try again later.',
}

export function StatusPage() {
  const server = useQuery({
    queryKey: ['health'],
    queryFn: ({ signal }) => dataOf(api.GET('/api/health', { signal })),
  })
  const database = useQuery({
    queryKey: ['health', 'database'],
    queryFn: ({ signal }) => dataOf(api.GET('/api/health/database', { signal })),
  })
  const models = useQuery({
    queryKey: ['health', 'models'],
    queryFn: ({ signal }) => dataOf(api.GET('/api/health/models', { signal })),
  })
  const all = [server, database, models]
  const asking = all.some(({ isFetching }) => isFetching)

  return (
    <>
      <PageTitle note="What works now. Each answer is at most one minute old.">Status</PageTitle>
      <Sheet>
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
                  <span className={page.problem}>It does not answer. Try again in a minute.</span>
                )}{' '}
                <small className={css.detail}>Checked at {timeOf(checked_at)}</small>
              </>
            )}
          </Row>
          {(Object.keys(jobs) as Job['job'][]).map((job) => (
            <Row key={job} name={jobs[job]} of={models}>
              {(list) => <JobState job={list.find((one) => one.job === job)} />}
            </Row>
          ))}
        </dl>
        <p className={page.small}>
          Once a day Dvara asks each model a test question. Between two checks it also counts the
          real answers.
        </p>
        <div className={page.actions}>
          <Button
            look="light"
            isPending={asking}
            onPress={() => {
              for (const one of all) one.refetch()
            }}
          >
            {asking ? 'Checking' : 'Check again'}
          </Button>
        </div>
      </Sheet>
    </>
  )
}

function JobState({ job }: { job: Job | undefined }) {
  if (!job) return 'Nobody knows.'
  return (
    <>
      <span className={job.state === 'down' ? page.problem : undefined}>{states[job.state]}</span>{' '}
      <small className={css.detail}>
        {job.checked_at ? `Last check ${momentOf(job.checked_at)}` : 'No check yet'}
      </small>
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
          <span className={page.problem}>No answer. Check your connection and try again.</span>
        ) : data === undefined ? (
          'Asking. The first answer can take some seconds.'
        ) : (
          children(data)
        )}
      </dd>
    </div>
  )
}
