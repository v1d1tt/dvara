import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { getRouteApi, Link, useNavigate } from '@tanstack/react-router'
import { type FormEvent, useState } from 'react'
import { PersonOnly } from '../account/Gate'
import { api, dataOf, Problem } from '../api/client'
import type { components } from '../api/schema'
import { Area } from '../ui/Area'
import { Button } from '../ui/Button'
import { Check, Field } from '../ui/Field'
import { Loaded, Wrong } from '../ui/Loaded'
import { PageTitle, Sheet } from '../ui/Page'
import * as page from '../ui/Page.css'
import { openingsQuery } from './queries'

type Openings = components['schemas']['Openings']

/** The home of a team: its openings. */
export function OpeningsPage() {
  const { team } = getRouteApi('/teams/$team/openings').useParams()
  return (
    <PersonOnly>
      <OfOneTeam key={team} team={team} />
    </PersonOnly>
  )
}

function OfOneTeam({ team }: { team: string }) {
  const openings = useQuery(openingsQuery(team))
  const isGone = openings.error instanceof Problem && [404, 422].includes(openings.error.status)
  if (isGone) {
    return (
      <>
        <PageTitle>This team is not here</PageTitle>
        <p>
          It does not exist, or you are not a member.{' '}
          <Link to="/teams" className={page.link}>
            Go to your teams
          </Link>
        </p>
      </>
    )
  }
  return (
    <>
      <PageTitle
        note={
          <Link to="/teams/$team" params={{ team }} className={page.link}>
            Members and settings of the team
          </Link>
        }
      >
        {openings.data ? `Openings of ${openings.data.team_name}` : 'Openings'}
      </PageTitle>
      <Loaded of={openings}>
        {(data) => (
          <>
            <List openings={data.openings} />
            <NewOpening team={team} contactLine={data.contact_line} />
          </>
        )}
      </Loaded>
    </>
  )
}

function List({ openings }: { openings: Openings['openings'] }) {
  return (
    <Sheet>
      {openings.length === 0 ? (
        <p>No opening yet. An opening is a job that you want to fill. Make one below.</p>
      ) : (
        <ul className={page.rows}>
          {openings.map((one) => (
            <li key={one.id} className={page.row}>
              <Link to="/openings/$opening" params={{ opening: one.id }} className={page.rowLink}>
                {one.title}
              </Link>
              <span className={page.small}>
                {one.state === 'open' ? 'Open' : 'Closed'}
                {one.locked && ', guide locked'}
                {', '}
                {one.candidates === 0 ? 'no candidates yet' : `${one.candidates} candidates`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  )
}

function NewOpening({ team, contactLine: start }: { team: string; contactLine: string }) {
  const queries = useQueryClient()
  const navigate = useNavigate()
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [contactLine, setContactLine] = useState(start)
  const [nextSteps, setNextSteps] = useState('')
  const [camera, setCamera] = useState(false)
  const [wasSent, setSent] = useState(false)
  // The same key again makes no second opening, for example when the first answer got lost.
  const [key] = useState(() => crypto.randomUUID())
  const create = useMutation({
    mutationFn: () =>
      dataOf(
        api.POST('/api/teams/{team}/openings', {
          params: { path: { team } },
          body: {
            key,
            title,
            description,
            contact_line: contactLine,
            next_steps: nextSteps,
            camera,
          },
        }),
      ),
    onSuccess: async ({ id }) => {
      await queries.invalidateQueries({ queryKey: openingsQuery(team).queryKey })
      await navigate({ to: '/openings/$opening', params: { opening: id } })
    },
  })

  function send(event: FormEvent) {
    event.preventDefault()
    setSent(true)
    if (title.trim()) create.mutate()
  }

  return (
    <Sheet title="New opening">
      <form onSubmit={send} className={page.form} noValidate>
        <Field
          label="Title of the job"
          help="Candidates see it."
          value={title}
          onChange={setTitle}
          maxLength={120}
          autoComplete="off"
          problem={wasSent && !title.trim() ? 'Write the title of the job.' : undefined}
        />
        <Area
          label="Job description"
          help="Paste the whole text. The draft of the guide is written from it."
          value={description}
          onChange={setDescription}
          maxLength={10_000}
          rows={6}
        />
        <Field
          label="Contact line"
          help="For candidates with a question."
          value={contactLine}
          onChange={setContactLine}
          maxLength={200}
        />
        <Area
          label="What happens next"
          help="The candidate reads it after the interview."
          value={nextSteps}
          onChange={setNextSteps}
          maxLength={1000}
        />
        <Check isSelected={camera} onChange={setCamera}>
          Ask the candidate for a camera check
        </Check>
        <div>
          <Button look="main" type="submit" isPending={create.isPending}>
            Make the opening
          </Button>
        </div>
        <Wrong error={create.error} />
      </form>
    </Sheet>
  )
}
