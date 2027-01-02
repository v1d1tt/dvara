import { useMutation, useQueryClient } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import { type FormEvent, useId, useState } from 'react'
import { api, dataOf } from '../api/client'
import type { components } from '../api/schema'
import { signInProblem } from '../api/words'
import { Button } from '../ui/Button'
import { Confirm } from '../ui/Confirm'
import { Check, Field } from '../ui/Field'
import * as field from '../ui/Field.css'
import { Loaded, Wrong } from '../ui/Loaded'
import { PageTitle, Sheet } from '../ui/Page'
import * as css from '../ui/Page.css'
import { useVoiceChoice } from '../voice/choice'
import { OnlyIEnd, VoiceChoice } from '../voice/VoiceChoice'
import { PersonOnly } from './Gate'
import { DeleteAccount, SignOut, SignOutEverywhere } from './leave'
import { OwnAccount } from './OwnAccount'
import { ProviderButton, type Way, wayNames } from './ProviderButton'
import { meQuery, useMe, useSignIn } from './session'
import { zonesWith } from './zones'

type Me = components['schemas']['Me']

export function SettingsPage() {
  return (
    <>
      <PageTitle>Settings</PageTitle>
      <PersonOnly>
        <Settings />
      </PersonOnly>
    </>
  )
}

function Settings() {
  const me = useMe()
  const { own_account } = getRouteApi('/settings').useSearch()
  return (
    <Loaded of={me}>
      {(data) => (
        <>
          <Details me={data} />
          <SignInWays me={data} />
          <WhoReads me={data} />
          <Voice />
          <OwnAccount account={data.own_account} came={own_account}>
            <p>
              You can practise on your own account at OpenRouter. Then your interviews have no daily
              limit, and only OpenRouter gets your answers, not Google and not Cloudflare.
            </p>
          </OwnAccount>
          <Sheet title="Your sessions">
            <p>A sign-in ends by itself after 14 days.</p>
            <div className={css.actions}>
              <SignOut />
              <SignOutEverywhere />
            </div>
          </Sheet>
          <Sheet title="Delete the account">
            <p>If you own a team, make another member the owner first, or delete the team.</p>
            <div className={css.actions}>
              <DeleteAccount />
            </div>
          </Sheet>
        </>
      )}
    </Loaded>
  )
}

function Details({ me }: { me: Me }) {
  const queries = useQueryClient()
  const zoneId = useId()
  const [name, setName] = useState(me.name)
  const [zone, setZone] = useState(me.time_zone)
  const zones = zonesWith(me.time_zone)
  const save = useMutation({
    mutationFn: () =>
      dataOf(api.PATCH('/api/me', { body: { name, ...(zone && { time_zone: zone }) } })),
    onSuccess: (data) => queries.setQueryData(meQuery.queryKey, data),
  })

  function send(event: FormEvent) {
    event.preventDefault()
    if (name.trim()) save.mutate()
  }

  return (
    <Sheet title="You">
      <form onSubmit={send} className={css.form} noValidate>
        <Field
          label="Your name"
          help="The members of your teams see it."
          value={name}
          onChange={(value) => {
            setName(value)
            save.reset()
          }}
          maxLength={80}
          autoComplete="name"
          problem={name.trim() ? undefined : 'Write the name that others can call you.'}
        />
        <div className={field.field}>
          <label htmlFor={zoneId} className={field.label}>
            Time zone
          </label>
          <select
            id={zoneId}
            className={field.input}
            value={zone}
            onChange={(event) => {
              setZone(event.target.value)
              save.reset()
            }}
          >
            {!me.time_zone && <option value="">Not chosen</option>}
            {zones.map((one) => (
              <option key={one} value={one}>
                {one.replaceAll('_', ' ')}
              </option>
            ))}
          </select>
        </div>
        <p>
          Email: <span className={css.strong}>{me.email}</span>
          <br />
          <span className={css.small}>
            It comes from your first sign-in and cannot change here.
          </span>
        </p>
        <div className={css.actions}>
          <Button look="main" type="submit" isPending={save.isPending}>
            Save
          </Button>
          <span role="status">{save.isSuccess && 'Saved.'}</span>
        </div>
        <Wrong error={save.error} />
      </form>
    </Sheet>
  )
}

function SignInWays({ me }: { me: Me }) {
  const { error } = getRouteApi('/settings').useSearch()
  const ready = useSignIn().data?.ways ?? []
  return (
    <Sheet title="Ways to sign in">
      <p>With a second way you can still sign in when you lose the first one.</p>
      {error && (
        <p role="alert" className={css.problem}>
          {signInProblem(error)}
        </p>
      )}
      <ul className={css.rows}>
        {(Object.keys(wayNames) as Way[]).map((way) => {
          const linked = me.sign_ins.find((one) => one.way === way)
          const isReady = ready.some((one) => one.way === way && one.ready)
          return (
            <li key={way} className={css.row}>
              <span className={css.rowText}>
                <span className={css.strong}>{wayNames[way]}</span>
                <br />
                <span className={css.small}>
                  {linked ? linked.label || 'Added' : isReady ? 'Not added' : 'Not ready yet'}
                </span>
              </span>
              {linked
                ? me.sign_ins.length > 1 && <RemoveWay way={way} />
                : isReady && (
                    <ProviderButton way={way} process="connect" back="/settings">
                      {`Add ${wayNames[way]}`}
                    </ProviderButton>
                  )}
            </li>
          )
        })}
      </ul>
    </Sheet>
  )
}

function WhoReads({ me }: { me: Me }) {
  const queries = useQueryClient()
  const save = useMutation({
    mutationFn: (google_service: boolean) =>
      dataOf(api.PATCH('/api/me', { body: { google_service } })),
    onSuccess: (data) => queries.setQueryData(meQuery.queryKey, data),
  })
  // The box shows the wish at once, and goes back when the server does not save it.
  const isOn = save.isPending ? save.variables : me.google_service
  return (
    <Sheet title="Who reads your practice answers">
      <p>
        With this switch on, Google Gemini looks which points your answer shows. Google can use the
        text to make its products better, and people at Google can read it. A question about your
        own work can name your project, and Google gets it too. In a coding interview it also gets
        your code. With the switch off, only Cloudflare reads your answers. Then the interviewer
        needs a little longer.
      </p>
      <Check isSelected={isOn} onChange={(value) => save.mutate(value)}>
        Google may read my practice answers
      </Check>
      <span role="status">{save.isSuccess && 'Saved.'}</span>
      <Wrong error={save.error} />
    </Sheet>
  )
}

function Voice() {
  const choice = useVoiceChoice()
  return (
    <Sheet title="Interviews by voice">
      <p>You choose before each interview if you speak or type.</p>
      <VoiceChoice choice={choice} />
      <OnlyIEnd choice={choice} />
      <span role="status">{choice.isSaved && 'Saved.'}</span>
      <Wrong error={choice.error} />
    </Sheet>
  )
}

function RemoveWay({ way }: { way: Way }) {
  const queries = useQueryClient()
  const remove = useMutation({
    mutationFn: () => dataOf(api.DELETE('/api/me/sign-ins/{way}', { params: { path: { way } } })),
    onSuccess: (data) => queries.setQueryData(meQuery.queryKey, data),
  })
  return (
    <Confirm
      label="Remove"
      name={`Remove ${wayNames[way]}`}
      question={`You will not be able to sign in with ${wayNames[way]}. The other way stays.`}
      yes={`Remove ${wayNames[way]}`}
      run={() => remove.mutate()}
      isPending={remove.isPending}
      error={remove.error}
    />
  )
}
