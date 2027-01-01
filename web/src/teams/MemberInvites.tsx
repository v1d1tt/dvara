import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api, dataOf, done } from '../api/client'
import type { components } from '../api/schema'
import { Button } from '../ui/Button'
import { Confirm } from '../ui/Confirm'
import { Field } from '../ui/Field'
import { Wrong } from '../ui/Loaded'
import { Sheet } from '../ui/Page'
import * as css from '../ui/Page.css'
import { dayOf, momentOf, teamQuery } from './queries'

type Team = components['schemas']['TeamOut']

export function MemberInvites({ team }: { team: Team }) {
  const queries = useQueryClient()
  // A new key for each link. The same key again after a lost answer makes no second invite.
  const [key, setKey] = useState(() => crypto.randomUUID())
  const create = useMutation({
    mutationFn: () =>
      dataOf(
        api.POST('/api/teams/{team}/member-invites', {
          params: { path: { team: team.id } },
          body: { key },
        }),
      ),
    onSuccess: () => {
      setKey(crypto.randomUUID())
      return queries.invalidateQueries({ queryKey: teamQuery(team.id).queryKey })
    },
  })
  const isOpen = team.member_invites.some((one) => one.id === create.data?.id)

  return (
    <Sheet title="Invite a member">
      <p>
        Each link works for one person and for 7 days. That person joins as a recruiter. Send the
        link only to the person that you mean.
      </p>
      {create.data && isOpen && <NewLink key={create.data.id} token={create.data.token} />}
      <div>
        <Button look="main" isPending={create.isPending} onPress={() => create.mutate()}>
          {create.data ? 'Make another link' : 'Make a link'}
        </Button>
      </div>
      <Wrong error={create.error} />
      {team.member_invites.length > 0 && (
        <ul className={css.rows} aria-label="Open links">
          {team.member_invites.map((one) => (
            <li key={one.id} className={css.row}>
              <span className={css.rowText}>
                Link of {momentOf(one.created_at)}
                <br />
                <span className={css.small}>Not used yet. It ends on {dayOf(one.ends_at)}.</span>
              </span>
              <DeleteInvite team={team.id} invite={one.id} date={momentOf(one.created_at)} />
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  )
}

function NewLink({ token }: { token: string }) {
  const [said, setSaid] = useState('')
  // After '#', so that no server log and no other site ever gets it.
  const link = `${window.location.origin}/join#${token}`

  async function copy() {
    try {
      await navigator.clipboard.writeText(link)
      setSaid('Copied.')
    } catch {
      setSaid('The browser did not allow it. Select the link and copy it.')
    }
  }

  return (
    <div className={css.form}>
      <Field
        label="The new link"
        help="Copy it now. We do not save it, so we cannot show it again."
        value={link}
        isReadOnly
        onFocus={(event) => {
          if (event.target instanceof HTMLInputElement) event.target.select()
        }}
      />
      <div className={css.actions}>
        <Button look="light" onPress={copy}>
          Copy the link
        </Button>
        <span role="status">{said}</span>
      </div>
    </div>
  )
}

function DeleteInvite({ team, invite, date }: { team: string; invite: string; date: string }) {
  const queries = useQueryClient()
  const remove = useMutation({
    mutationFn: () =>
      done(
        api.DELETE('/api/teams/{team}/member-invites/{invite}', {
          params: { path: { team, invite } },
        }),
      ),
    onSuccess: () => queries.invalidateQueries({ queryKey: teamQuery(team).queryKey }),
  })
  return (
    <Confirm
      label="Delete"
      name={`Delete the link of ${date}`}
      question="The link will stop working at once."
      yes="Delete the link"
      run={() => remove.mutate()}
      isPending={remove.isPending}
      error={remove.error}
    />
  )
}
