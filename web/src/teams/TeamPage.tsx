import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { getRouteApi, Link, useNavigate } from '@tanstack/react-router'
import { type FormEvent, useState } from 'react'
import { PersonOnly } from '../account/Gate'
import { OwnAccount } from '../account/OwnAccount'
import { api, dataOf, done, Problem } from '../api/client'
import type { components } from '../api/schema'
import { Button } from '../ui/Button'
import { Confirm } from '../ui/Confirm'
import { Field } from '../ui/Field'
import { Loaded, Wrong } from '../ui/Loaded'
import { PageTitle, Sheet } from '../ui/Page'
import * as css from '../ui/Page.css'
import { TypeToDelete } from '../ui/TypeToDelete'
import { MemberInvites } from './MemberInvites'
import { roleNames, teamQuery, teamsQuery } from './queries'

type Team = components['schemas']['TeamOut']
type Member = components['schemas']['MemberOut']

export function TeamPage() {
  const { team } = getRouteApi('/teams/$team').useParams()
  return (
    <PersonOnly>
      {/* Another team is another page: no typed text goes along. */}
      <OneTeam key={team} id={team} />
    </PersonOnly>
  )
}

function OneTeam({ id }: { id: string }) {
  const team = useQuery(teamQuery(id))
  const { own_account } = getRouteApi('/teams/$team').useSearch()
  const isGone = team.error instanceof Problem && [404, 422].includes(team.error.status)
  if (isGone) {
    return (
      <>
        <PageTitle>This team is not here</PageTitle>
        <p>
          It does not exist, or you are not a member.{' '}
          <Link to="/teams" className={css.link}>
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
          team.data && (
            <>
              {team.data.role === 'owner'
                ? 'You are the owner of this team.'
                : 'You are a recruiter of this team.'}{' '}
              <Link to="/teams/$team/openings" params={{ team: id }} className={css.link}>
                Openings of the team
              </Link>
            </>
          )
        }
      >
        {team.data?.name ?? 'Team'}
      </PageTitle>
      <Loaded of={team}>
        {(data) => (
          <>
            <Members team={data} />
            {data.role === 'owner' ? (
              <>
                <MemberInvites team={data} />
                <OwnAccount account={data.own_account} team={id} came={own_account}>
                  <p>
                    A team can have its own account at OpenRouter. The drafted guides of its
                    openings then run there, at most 20 a day.
                  </p>
                </OwnAccount>
                <TeamDetails team={data} />
                <DeleteTeam team={data} />
              </>
            ) : (
              <>
                {data.own_account && (
                  <Sheet title="Own account">
                    <p>This team has an own account at OpenRouter. Only the owner can change it.</p>
                  </Sheet>
                )}
                <Leave team={data} />
              </>
            )}
          </>
        )}
      </Loaded>
    </>
  )
}

function Members({ team }: { team: Team }) {
  return (
    <Sheet title="Members">
      <ul className={css.rows}>
        {team.members.map((one) => (
          <li key={one.id} className={css.row}>
            <span className={css.rowText}>
              <span className={css.strong}>{one.name}</span>
              {one.is_me && ' (you)'}
              <br />
              <span className={css.small}>
                {roleNames[one.role]}, {one.email}
              </span>
            </span>
            {team.role === 'owner' && !one.is_me && (
              <>
                <HandOver team={team} to={one} />
                <Remove team={team} member={one} />
              </>
            )}
          </li>
        ))}
      </ul>
    </Sheet>
  )
}

function HandOver({ team, to }: { team: Team; to: Member }) {
  const queries = useQueryClient()
  const handOver = useMutation({
    mutationFn: () =>
      dataOf(
        api.POST('/api/teams/{team}/owner', {
          params: { path: { team: team.id } },
          body: { person: to.id },
        }),
      ),
    onSuccess: (data) => {
      queries.setQueryData(teamQuery(team.id).queryKey, data)
      queries.invalidateQueries({ queryKey: teamsQuery.queryKey, exact: true })
    },
  })
  return (
    <Confirm
      label="Make owner"
      name={`Make ${to.name} the owner`}
      question={`${to.name} becomes the owner. You stay in the team as a recruiter and cannot take it back by yourself.`}
      yes={`Make ${to.name} the owner`}
      run={() => handOver.mutate()}
      isPending={handOver.isPending}
      error={handOver.error}
    />
  )
}

const removal = (team: string, person: string) =>
  done(api.DELETE('/api/teams/{team}/members/{person}', { params: { path: { team, person } } }))

function Remove({ team, member }: { team: Team; member: Member }) {
  const queries = useQueryClient()
  const remove = useMutation({
    mutationFn: () => removal(team.id, member.id),
    onSuccess: () => queries.invalidateQueries({ queryKey: teamQuery(team.id).queryKey }),
  })
  return (
    <Confirm
      label="Remove"
      name={`Remove ${member.name}`}
      question={`${member.name} will not see this team any more.`}
      yes={`Remove ${member.name}`}
      run={() => remove.mutate()}
      isPending={remove.isPending}
      error={remove.error}
    />
  )
}

/** After the team is gone for this person: first the list, then forget the team. */
function useGoToTeams(team: string) {
  const queries = useQueryClient()
  const navigate = useNavigate()
  return async () => {
    await queries.invalidateQueries({ ...teamsQuery, exact: true })
    await navigate({ to: '/teams', replace: true })
    queries.removeQueries({ queryKey: teamQuery(team).queryKey })
  }
}

function Leave({ team }: { team: Team }) {
  const goToTeams = useGoToTeams(team.id)
  const me = team.members.find((one) => one.is_me)
  const leave = useMutation({
    mutationFn: () => removal(team.id, me?.id ?? ''),
    onSuccess: goToTeams,
  })
  return (
    <Sheet title="Leave the team">
      <p>You need a new invite link to come back.</p>
      <div className={css.actions}>
        <Confirm
          label="Leave the team"
          question={`You will not see '${team.name}' any more.`}
          yes="Leave the team"
          run={() => leave.mutate()}
          isPending={leave.isPending}
          error={leave.error}
        />
      </div>
    </Sheet>
  )
}

function TeamDetails({ team }: { team: Team }) {
  const queries = useQueryClient()
  const [name, setName] = useState(team.name)
  const [contactLine, setContactLine] = useState(team.contact_line)
  const save = useMutation({
    mutationFn: () =>
      dataOf(
        api.PATCH('/api/teams/{team}', {
          params: { path: { team: team.id } },
          body: { name, contact_line: contactLine },
        }),
      ),
    onSuccess: (data) => {
      queries.setQueryData(teamQuery(team.id).queryKey, data)
      queries.invalidateQueries({ queryKey: teamsQuery.queryKey, exact: true })
    },
  })

  function send(event: FormEvent) {
    event.preventDefault()
    if (name.trim()) save.mutate()
  }

  return (
    <Sheet title="About the team">
      <form onSubmit={send} className={css.form} noValidate>
        <Field
          label="Name of the team"
          value={name}
          onChange={(value) => {
            setName(value)
            save.reset()
          }}
          maxLength={80}
          autoComplete="organization"
          problem={name.trim() ? undefined : 'Write a name for the team.'}
        />
        <Field
          label="Contact line"
          help="One line for candidates with a question, for example an email address. You can leave it empty."
          value={contactLine}
          onChange={(value) => {
            setContactLine(value)
            save.reset()
          }}
          maxLength={200}
        />
        <div className={css.actions}>
          <Button look="light" type="submit" isPending={save.isPending}>
            Save
          </Button>
          <span role="status">{save.isSuccess && 'Saved.'}</span>
        </div>
        <Wrong error={save.error} />
      </form>
    </Sheet>
  )
}

function DeleteTeam({ team }: { team: Team }) {
  const goToTeams = useGoToTeams(team.id)
  const [name, setName] = useState('')
  const remove = useMutation({
    mutationFn: () =>
      done(
        api.DELETE('/api/teams/{team}', {
          params: { path: { team: team.id } },
          body: { name: team.name },
        }),
      ),
    onSuccess: goToTeams,
  })
  return (
    <Sheet title="Delete the team">
      <p>To leave the team without deleting it, make another member the owner first.</p>
      <div className={css.actions}>
        <TypeToDelete
          label="Delete the team"
          lost="The team and its invite links go away at once, for all members. Nobody can bring them back."
          word={team.name}
          value={name}
          onChange={setName}
          run={() => remove.mutate()}
          isPending={remove.isPending}
          error={remove.error}
        />
      </div>
    </Sheet>
  )
}
