import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { type FormEvent, useState } from 'react'
import { api, dataOf } from '../api/client'
import { NewLink } from '../teams/NewLink'
import { dayOf, momentOf } from '../teams/queries'
import { Choice } from '../ui/Area'
import { Button } from '../ui/Button'
import { Confirm } from '../ui/Confirm'
import { Field } from '../ui/Field'
import { Loaded, Wrong } from '../ui/Loaded'
import { Sheet } from '../ui/Page'
import * as page from '../ui/Page.css'
import {
  type Attempt,
  type Candidate,
  candidatesQuery,
  type Opening,
  openingQuery,
} from './queries'

type Props = { opening: Opening; isGuideSaved: boolean }

const stateNames: Record<Attempt['state'] | 'declined', string> = {
  not_opened: 'Not opened',
  opened: 'Opened',
  in_the_interview: 'In the interview',
  finished: 'Finished',
  declined: 'Declined',
  expired: 'Expired',
  stopped: 'Stopped',
}

/** The day in the zone of this browser, as the date field wants it. */
function inDays(days: number): string {
  const day = new Date()
  day.setDate(day.getDate() + days)
  const two = (number: number) => String(number).padStart(2, '0')
  return `${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}`
}

/** The link works until the end of the chosen day. */
const endOf = (day: string) => new Date(`${day}T23:59:59`).toISOString()

type ExtraTime = '0' | '25' | '50' | '100'
const extraTimes: Record<ExtraTime, string> = {
  0: 'No extra time',
  25: '25% more time',
  50: '50% more time',
  100: 'Twice the time',
}

/** A member does the interview of the guide before a candidate does. */
export function TestRun({ opening, isGuideSaved }: Props) {
  const navigate = useNavigate()
  const [key] = useState(() => crypto.randomUUID())
  const start = useMutation({
    mutationFn: () =>
      dataOf(
        api.POST('/api/openings/{opening}/test-runs', {
          params: { path: { opening: opening.id } },
          body: { key },
        }),
      ),
    onSuccess: ({ interview }) => navigate({ to: '/interviews/$interview', params: { interview } }),
  })
  const isReady = opening.missing.length === 0 && isGuideSaved
  return (
    <Sheet title="Try the interview yourself">
      <p>
        You get the same room and the same rules as a candidate, with the guide as it is saved now.
        A test run does not lock the guide. Only you see its report.
      </p>
      {!isReady && <p>{whyNot(opening)}</p>}
      <div>
        <Button
          look="light"
          isDisabled={!isReady}
          isPending={start.isPending}
          onPress={() => start.mutate()}
        >
          Start a test run
        </Button>
      </div>
      <Wrong error={start.error} />
    </Sheet>
  )
}

const whyNot = (opening: Opening) =>
  opening.missing.length > 0
    ? 'The guide has gaps. Fill them and save the guide first.'
    : 'Your last changes of the guide are not saved yet. Save the guide first.'

export function Candidates({ opening, isGuideSaved }: Props) {
  const candidates = useQuery(candidatesQuery(opening.id))
  return (
    <Sheet title="Candidates" id="candidates">
      <NewCandidate opening={opening} isGuideSaved={isGuideSaved} />
      <Loaded of={candidates}>
        {(all) =>
          all.length === 0 ? (
            <p>No candidates yet.</p>
          ) : (
            <ul className={page.rows} aria-label="Candidates">
              {all.map((one) => (
                <Row key={one.id} candidate={one} opening={opening} />
              ))}
            </ul>
          )
        }
      </Loaded>
    </Sheet>
  )
}

/** After each change the list is old, and after the first invite the guide is locked. */
function useRefresh(opening: Opening) {
  const queries = useQueryClient()
  return () =>
    Promise.all([
      queries.invalidateQueries({ queryKey: candidatesQuery(opening.id).queryKey }),
      queries.invalidateQueries({ queryKey: openingQuery(opening.id).queryKey, exact: true }),
      queries.invalidateQueries({ queryKey: ['openings', 'of', opening.team_id] }),
    ])
}

function NewCandidate({ opening, isGuideSaved }: Props) {
  const refresh = useRefresh(opening)
  const [label, setLabel] = useState('')
  const [day, setDay] = useState(() => inDays(7))
  const [extraTime, setExtraTime] = useState<ExtraTime>('0')
  const [wasSent, setSent] = useState(false)
  // The same key again after a lost answer makes no second candidate.
  const [key, setKey] = useState(() => crypto.randomUUID())
  const create = useMutation({
    mutationFn: async () => {
      const made = await dataOf(
        api.POST('/api/openings/{opening}/invites', {
          params: { path: { opening: opening.id } },
          body: { key, label, ends_at: endOf(day), extra_time: numberOf(extraTime) },
        }),
      )
      return { ...made, label }
    },
    onSuccess: () => {
      setKey(crypto.randomUUID())
      setLabel('')
      setExtraTime('0')
      setSent(false)
      return refresh()
    },
  })

  if (opening.missing.length > 0 || !isGuideSaved) return <p>{whyNot(opening)}</p>
  if (opening.state !== 'open') {
    return (
      <p>The opening is closed, so there are no new invites. Links that you sent still work.</p>
    )
  }

  function send(event: FormEvent) {
    event.preventDefault()
    setSent(true)
    if (label.trim() && day) create.mutate()
  }

  return (
    <form onSubmit={send} className={page.form} noValidate>
      {!opening.locked && (
        <p>
          The first invite locks the guide, so that every candidate gets the same questions. To
          change it later, copy the opening.
        </p>
      )}
      <Field
        label="Label for the candidate"
        help="Only your team sees it, for example a name or a number. It stays when the candidate says no."
        value={label}
        onChange={setLabel}
        maxLength={80}
        autoComplete="off"
        problem={wasSent && !label.trim() ? 'Write a label.' : undefined}
      />
      <TimeFields {...{ day, setDay, extraTime, setExtraTime }} />
      <div>
        <Button look="light" type="submit" isPending={create.isPending}>
          {opening.locked ? 'Make a link' : 'Lock the guide and make a link'}
        </Button>
      </div>
      <Wrong error={create.error} />
      {create.data && (
        <NewLink
          key={create.data.token}
          label={`The link for ${create.data.label}`}
          path="/i"
          token={create.data.token}
        />
      )}
    </form>
  )
}

const numberOf = (time: ExtraTime) => Number(time) as 0 | 25 | 50 | 100

type TimeProps = {
  day: string
  setDay: (day: string) => void
  extraTime: ExtraTime
  setExtraTime: (time: ExtraTime) => void
}

function TimeFields({ day, setDay, extraTime, setExtraTime }: TimeProps) {
  return (
    <>
      <LastDay day={day} setDay={setDay} />
      <Choice
        label="Extra time"
        help="It makes the whole interview and each answer longer. Write no reason for it anywhere."
        value={extraTime}
        onChange={(value) => setExtraTime(value as ExtraTime)}
      >
        {Object.entries(extraTimes).map(([value, name]) => (
          <option key={value} value={value}>
            {name}
          </option>
        ))}
      </Choice>
    </>
  )
}

type DayProps = Pick<TimeProps, 'day' | 'setDay'> & { label?: string }

const LastDay = ({ label = 'Last day of the link', day, setDay }: DayProps) => (
  <Field
    label={label}
    type="date"
    value={day}
    onChange={setDay}
    problem={day ? undefined : 'Choose a day.'}
  />
)

function Row({ candidate, opening }: { candidate: Candidate; opening: Opening }) {
  const [isOpen, setOpen] = useState(false)
  const { label, state, declined_on, attempts } = candidate
  const [newest, ...earlier] = attempts
  return (
    <li className={page.row}>
      <div className={page.rowText}>
        <p className={page.strong}>{label}</p>
        <p className={page.small}>
          {stateNames[state]}
          {declined_on && ` on ${dayOf(declined_on)}. Everything else is deleted.`}
          {newest && `. ${factsOf(newest)}`}
        </p>
        {earlier.map((one) => (
          <p key={one.invite} className={page.small}>
            Attempt {one.attempt}: {stateNames[one.state]}. {factsOf(one)}
          </p>
        ))}
      </div>
      {newest && (
        <Button
          look="light"
          aria-expanded={isOpen}
          aria-label={`${isOpen ? 'Close' : 'Change'} ${label}`}
          onPress={() => setOpen(!isOpen)}
        >
          {isOpen ? 'Close' : 'Change'}
        </Button>
      )}
      {newest && isOpen && <Changes label={label} newest={newest} opening={opening} />}
    </li>
  )
}

/** Dates and facts of one attempt, in one line. */
function factsOf(one: Attempt): string {
  const isLive = ['not_opened', 'opened', 'in_the_interview'].includes(one.state)
  return [
    `Link made on ${dayOf(one.created_at)}`,
    one.opened_at && `opened on ${momentOf(one.opened_at)}`,
    isLive && `works until ${momentOf(one.ends_at)}`,
    one.extra_time > 0 && extraTimes[String(one.extra_time) as ExtraTime].toLowerCase(),
    one.attempt > 1 && `attempt ${one.attempt} because: ${one.reason}`,
  ]
    .filter(Boolean)
    .join(', ')
    .concat('.')
}

type ChangesProps = { label: string; newest: Attempt; opening: Opening }

function Changes({ label, newest, opening }: ChangesProps) {
  const refresh = useRefresh(opening)
  const params = { path: { invite: newest.invite } }
  const [day, setDay] = useState(() => inDays(7))
  const change = useMutation({
    mutationFn: (body: { ends_at?: string; stop?: true }) =>
      dataOf(api.PATCH('/api/invites/{invite}', { params, body })),
    onSuccess: refresh,
  })
  const isOver = ['finished', 'stopped'].includes(newest.state)
  const [wantsNew, setWantsNew] = useState(isOver)
  return (
    <div className={page.ask}>
      {!isOver && (
        <>
          <LastDay label="New last day" day={day} setDay={setDay} />
          <div className={page.actions}>
            <Button
              look="light"
              isDisabled={!day}
              isPending={change.isPending}
              onPress={() => change.mutate({ ends_at: endOf(day) })}
            >
              Move the last day
            </Button>
            {newest.state !== 'expired' && (
              <Confirm
                label="Stop the link"
                name={`Stop the link of ${label}`}
                question="The link stops at once. If the candidate is in the interview, it ends, and the sent answers stay."
                yes="Stop it"
                run={() => change.mutate({ stop: true })}
                isPending={change.isPending}
                error={null}
              />
            )}
            <span role="status">{change.isSuccess && 'Saved.'}</span>
          </div>
          <Wrong error={change.error} />
        </>
      )}
      {wantsNew ? (
        <NewAttempt key={newest.invite} newest={newest} refresh={refresh} />
      ) : (
        <div>
          <Button look="light" onPress={() => setWantsNew(true)}>
            Give a new attempt
          </Button>
        </div>
      )}
    </div>
  )
}

function NewAttempt({ newest, refresh }: { newest: Attempt; refresh: () => Promise<unknown> }) {
  const [reason, setReason] = useState('')
  const [day, setDay] = useState(() => inDays(7))
  const [extraTime, setExtraTime] = useState(String(newest.extra_time) as ExtraTime)
  const [wasSent, setSent] = useState(false)
  const [key] = useState(() => crypto.randomUUID())
  const create = useMutation({
    mutationFn: () =>
      dataOf(
        api.POST('/api/invites/{invite}/attempts', {
          params: { path: { invite: newest.invite } },
          body: { key, reason, ends_at: endOf(day), extra_time: numberOf(extraTime) },
        }),
      ),
  })

  function send(event: FormEvent) {
    event.preventDefault()
    setSent(true)
    if (reason.trim() && day) create.mutate()
  }

  if (create.data) {
    return (
      <>
        <NewLink label="The link for the new attempt" path="/i" token={create.data.token} />
        <div>
          <Button look="light" onPress={() => void refresh()}>
            I have copied it
          </Button>
        </div>
      </>
    )
  }
  return (
    <form onSubmit={send} className={page.form} noValidate>
      <p>A new attempt ends the link before it. What the candidate did stays in the list.</p>
      <Field
        label="Reason for a new attempt"
        help="Your team sees it, for example 'the network was down'."
        value={reason}
        onChange={setReason}
        maxLength={200}
        autoComplete="off"
        problem={wasSent && !reason.trim() ? 'Write a reason.' : undefined}
      />
      <TimeFields {...{ day, setDay, extraTime, setExtraTime }} />
      <div>
        <Button look="light" type="submit" isPending={create.isPending}>
          Make a new attempt
        </Button>
      </div>
      <Wrong error={create.error} />
    </form>
  )
}
