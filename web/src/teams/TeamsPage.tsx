import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { type FormEvent, useState } from 'react'
import { PersonOnly } from '../account/Gate'
import { api, dataOf } from '../api/client'
import { Button } from '../ui/Button'
import { Field } from '../ui/Field'
import { Loaded, Wrong } from '../ui/Loaded'
import { PageTitle, Sheet } from '../ui/Page'
import * as css from '../ui/Page.css'
import { roleNames, teamsQuery } from './queries'

export function TeamsPage() {
  return (
    <>
      <PageTitle note="A team shares its openings and reports. You can be in more than one.">
        Your teams
      </PageTitle>
      <PersonOnly>
        <Teams />
      </PersonOnly>
    </>
  )
}

function Teams() {
  const teams = useQuery(teamsQuery)
  return (
    <Loaded of={teams}>
      {(list) => (
        <>
          <Sheet>
            {list.length === 0 ? (
              <p>
                You are not in a team yet. Make one below, or ask the owner of a team for an invite
                link.
              </p>
            ) : (
              <ul className={css.rows}>
                {list.map(({ id, name, role }) => (
                  <li key={id} className={css.row}>
                    <Link to="/teams/$team/openings" params={{ team: id }} className={css.rowLink}>
                      {name}
                    </Link>
                    <span className={css.small}>{roleNames[role]}</span>
                  </li>
                ))}
              </ul>
            )}
          </Sheet>
          <NewTeam />
        </>
      )}
    </Loaded>
  )
}

function NewTeam() {
  const queries = useQueryClient()
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [wasSent, setSent] = useState(false)
  // The same key again makes no second team, for example when the first answer got lost.
  const [key] = useState(() => crypto.randomUUID())
  const create = useMutation({
    mutationFn: () => dataOf(api.POST('/api/teams', { body: { key, name } })),
    onSuccess: async ({ id }) => {
      await queries.invalidateQueries({ queryKey: ['teams'], exact: true, refetchType: 'none' })
      await navigate({ to: '/teams/$team', params: { team: id } })
    },
  })

  function send(event: FormEvent) {
    event.preventDefault()
    setSent(true)
    if (name.trim()) create.mutate()
  }

  return (
    <Sheet title="New team">
      <form onSubmit={send} className={css.form} noValidate>
        <Field
          label="Name of the team"
          help="Candidates see it later."
          value={name}
          onChange={setName}
          maxLength={80}
          autoComplete="organization"
          problem={wasSent && !name.trim() ? 'Write a name for the team.' : undefined}
        />
        <div>
          <Button look="main" type="submit" isPending={create.isPending}>
            Make the team
          </Button>
        </div>
        <Wrong error={create.error} />
      </form>
    </Sheet>
  )
}
