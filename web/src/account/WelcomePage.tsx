import { useMutation, useQueryClient } from '@tanstack/react-query'
import { getRouteApi, Link } from '@tanstack/react-router'
import { type FormEvent, useState } from 'react'
import { api, dataOf } from '../api/client'
import type { components } from '../api/schema'
import { Button } from '../ui/Button'
import { Check, Field } from '../ui/Field'
import { Loaded, Wrong } from '../ui/Loaded'
import { PageTitle, Sheet } from '../ui/Page'
import * as css from '../ui/Page.css'
import { GoOn, withNext } from './Gate'
import { DeleteAccount, SignOut } from './leave'
import { meQuery, ownPath, START, useMe, useSignIn } from './session'
import { zoneOfBrowser } from './zones'

/** The first sign-in: a name and '18 or older'. */
export function WelcomePage() {
  const path = ownPath(getRouteApi('/welcome').useSearch().next)
  const signIn = useSignIn()
  return (
    <>
      <PageTitle note="Two things are missing before you can start.">Your first sign-in</PageTitle>
      <Loaded of={signIn}>
        {({ who }) =>
          who === 'newcomer' ? (
            <Newcomer />
          ) : who === 'person' ? (
            <GoOn path={path ?? START} />
          ) : (
            <GoOn path={withNext('/sign-in', path)} />
          )
        }
      </Loaded>
    </>
  )
}

function Newcomer() {
  const me = useMe()
  return (
    <Loaded of={me}>
      {(data) => (
        <>
          <FirstForm me={data} />
          <Sheet title="Not now">
            <div className={css.actions}>
              <SignOut />
              <DeleteAccount />
            </div>
          </Sheet>
        </>
      )}
    </Loaded>
  )
}

function FirstForm({ me }: { me: components['schemas']['Me'] }) {
  const queries = useQueryClient()
  const [name, setName] = useState(me.name)
  const [isAdult, setAdult] = useState(false)
  const [wasSent, setSent] = useState(false)
  const nameProblem = name.trim() ? undefined : 'Write the name that others can call you.'
  const adultProblem = isAdult ? undefined : 'You can use Dvara when you are 18 or older.'

  const save = useMutation({
    mutationFn: async () => {
      // A guess of the browser. If the server does not know this zone, the settings can set it.
      const time_zone = zoneOfBrowser()
      if (!me.time_zone) await api.PATCH('/api/me', { body: { time_zone } })
      return dataOf(api.PATCH('/api/me', { body: { name, is_adult: true } }))
    },
    onSuccess: async (data) => {
      queries.setQueryData(meQuery.queryKey, data)
      await queries.invalidateQueries({ queryKey: ['sign-in'] })
    },
  })

  function send(event: FormEvent) {
    event.preventDefault()
    setSent(true)
    if (!nameProblem && !adultProblem) save.mutate()
  }

  return (
    <Sheet>
      <form onSubmit={send} className={css.form} noValidate>
        <Field
          label="Your name"
          help="The members of your teams see it."
          value={name}
          onChange={setName}
          maxLength={80}
          autoComplete="name"
          problem={wasSent ? nameProblem : undefined}
        />
        <Check
          isSelected={isAdult}
          onChange={setAdult}
          problem={wasSent ? adultProblem : undefined}
        >
          I am 18 or older
        </Check>
        <p className={css.small}>
          If you go on, you accept the{' '}
          <Link to="/terms" className={css.link}>
            terms
          </Link>
          . The{' '}
          <Link to="/privacy" className={css.link}>
            privacy page
          </Link>{' '}
          says what we save.
        </p>
        <div>
          <Button look="main" type="submit" isPending={save.isPending}>
            Continue
          </Button>
        </div>
        <Wrong error={save.error} />
      </form>
    </Sheet>
  )
}
