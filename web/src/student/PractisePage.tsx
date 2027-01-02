import {
  keepPreviousData,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { type FormEvent, useState } from 'react'
import { Label, Radio, RadioGroup } from 'react-aria-components'
import { PersonOnly } from '../account/Gate'
import { useMe } from '../account/session'
import { api, dataOf, done } from '../api/client'
import type { components } from '../api/schema'
import { budgetQuery } from '../limits/budget'
import { isOver } from '../room/calls'
import { dayOf } from '../teams/queries'
import { Button } from '../ui/Button'
import { Confirm } from '../ui/Confirm'
import { timeOf } from '../ui/clock'
import { Check } from '../ui/Field'
import * as field from '../ui/Field.css'
import { Loaded, Wrong } from '../ui/Loaded'
import { PageTitle, Sheet } from '../ui/Page'
import * as css from '../ui/Page.css'

type Choices = components['schemas']['Choices']
type Length = 'short' | 'full'
type Type = components['schemas']['TypeOut']['type']
type Line = components['schemas']['InterviewWithScores']

const choicesQuery = queryOptions({
  queryKey: ['interview-choices'],
  queryFn: ({ signal }) => dataOf(api.GET('/api/interviews/choices', { signal })),
})

const listQuery = (page: number) =>
  queryOptions({
    queryKey: ['interviews', page],
    queryFn: ({ signal }) =>
      dataOf(api.GET('/api/interviews', { signal, params: { query: { page } } })),
    placeholderData: keepPreviousData,
  })

export function PractisePage() {
  return (
    <>
      <PageTitle note="An interviewer asks about your topics or your own work, reads your answer and asks again about what you said.">
        Practise
      </PageTitle>
      <PersonOnly>
        <Practise />
      </PersonOnly>
    </>
  )
}

function Practise() {
  const [page, setPage] = useState(1)
  const list = useQuery(listQuery(page))
  const choices = useQuery(choicesQuery)
  return (
    <Loaded of={list}>
      {({ interviews, has_more }) => (
        <>
          {interviews.length === 0 && page === 1 && <WhereItGoes />}
          <Loaded of={choices}>{(data) => <NewInterview choices={data} />}</Loaded>
          {(interviews.length > 0 || page > 1) && (
            <Sheet title="Your interviews">
              <ul className={css.rows}>
                {interviews.map((one) => (
                  <Row key={one.id} interview={one} />
                ))}
              </ul>
              {(page > 1 || has_more) && (
                <div className={css.actions}>
                  <Button look="light" isDisabled={page === 1} onPress={() => setPage(page - 1)}>
                    Newer
                  </Button>
                  <Button look="light" isDisabled={!has_more} onPress={() => setPage(page + 1)}>
                    Older
                  </Button>
                </div>
              )}
            </Sheet>
          )}
        </>
      )}
    </Loaded>
  )
}

/** Before the first interview. The same facts stand on the privacy page. */
function WhereItGoes() {
  return (
    <Sheet title="Where your answers go">
      <ul className={css.list}>
        <li>Dvara saves your answers. In practice nobody else sees them.</li>
        <li>
          AI services read each answer, to choose the next question: Google Gemini and Cloudflare.
          At the end Cloudflare reads all answers again, to explain your report. They get the
          questions and your answers, in a coding interview also your code, but not your name or
          email address. A question about your own work can name your project.
        </li>
        <li>
          Google can use the text to make its products better, and people at Google can read it. Do
          not write private things in an answer or in code. You can{' '}
          <Link to="/settings" className={css.link}>
            switch Google off in the settings
          </Link>
          .
        </li>
        <li>
          If you speak, Cloudflare gets the sound too and turns it into text. We never save the
          sound.
        </li>
        <li>If you connect an own account at OpenRouter, only that service gets them.</li>
        <li>You can delete each interview here at any time.</li>
      </ul>
      <p>
        <Link to="/privacy" className={css.link}>
          Read the privacy page
        </Link>
      </p>
    </Sheet>
  )
}

/** What is left today, and what a person can do when nothing is left. */
function Today({ choices: { today, own_account } }: { choices: Choices }) {
  const zone = useMe().data?.time_zone
  const pot = useQuery(budgetQuery)
  if (own_account) return <p>Your own account pays for new interviews, so they have no limit.</p>
  const newOnes = `New ones at ${timeOf(today.new_at, zone)}.`
  const isOver = today.started >= today.limit
  const isEmpty = pot.data?.students === false
  return (
    <>
      <p>
        Today: {Math.min(today.started, today.limit)} of {today.limit} interviews. {newOnes}
      </p>
      {(isOver || isEmpty) && (
        <p role="status">
          {isOver
            ? 'You started all your free interviews for today.'
            : 'The free AI units of today are used up. All students share them.'}{' '}
          You can start the next one at {timeOf(today.new_at, zone)}, or at any time with{' '}
          <Link to="/settings" hash="own-account" className={css.link}>
            your own account
          </Link>
          .
        </p>
      )}
    </>
  )
}

const types: Record<Type, { name: string; about: string }> = {
  concepts: {
    name: 'Concepts',
    about: 'Computer science topics that you choose, from a set of written questions.',
  },
  cv: {
    name: 'CV and project',
    about: 'Your own part in your projects, your choices, your code and the result.',
  },
  behavioural: {
    name: 'Behavioural',
    about: 'How you work: hard moments, decisions, other people, and what you learned.',
  },
  coding: {
    name: 'Coding',
    about: 'One problem in C++, Python or JavaScript, with tests that run in your browser.',
  },
}

const lengthNames: Record<Length, string> = { short: 'Short', full: 'Full' }

function NewInterview({ choices }: { choices: Choices }) {
  const queries = useQueryClient()
  const navigate = useNavigate()
  const [type, setType] = useState<Type>('concepts')
  const [fields, setFields] = useState(() => choices.fields.map((one) => one.field))
  const [length, setLength] = useState<Length>('short')
  const [wasSent, setSent] = useState(false)
  // The same key again makes no second interview, for example when the first answer got lost.
  const [key, setKey] = useState(() => crypto.randomUUID())
  const needsFields = type === 'concepts'
  const lengths = choices.types.find((one) => one.type === type)?.lengths ?? []
  const create = useMutation({
    mutationFn: () =>
      dataOf(
        api.POST('/api/interviews', {
          body: { key, type, length, fields: needsFields ? fields : [] },
        }),
      ),
    onSuccess: async ({ id }) => {
      await queries.invalidateQueries({ queryKey: ['interviews'], refetchType: 'none' })
      await navigate({ to: '/interviews/$interview', params: { interview: id } })
    },
  })

  /** Another choice is another interview. */
  function changed() {
    setKey(crypto.randomUUID())
    create.reset()
  }

  function send(event: FormEvent) {
    event.preventDefault()
    setSent(true)
    if (fields.length > 0 || !needsFields) create.mutate()
  }

  return (
    <Sheet title="New interview">
      <Today choices={choices} />
      <form onSubmit={send} className={css.form} noValidate>
        <RadioGroup
          className={css.choices}
          value={type}
          onChange={(value) => {
            setType(value as Type)
            changed()
          }}
        >
          <Label className={field.label}>Type</Label>
          {choices.types.map((one) => (
            <Radio
              key={one.type}
              value={one.type}
              isDisabled={!one.is_ready}
              className={field.check}
            >
              <span className={field.round} />
              <span>
                {types[one.type].name}{' '}
                <span className={css.small}>
                  {types[one.type].about}
                  {!one.is_ready && ' It needs your CV or your code.'}
                </span>
              </span>
            </Radio>
          ))}
        </RadioGroup>
        <p>
          <Link to="/setup" className={css.link}>
            {choices.types.every((one) => one.is_ready)
              ? 'Change your CV, your code, the job or your plan'
              : 'Add your CV, your code, the job you want or your plan'}
          </Link>
        </p>
        {needsFields && (
          <fieldset className={css.choices}>
            <legend className={css.legend}>Topics</legend>
            {choices.fields.map(({ field: one, name, cards }) => (
              <Check
                key={one}
                isSelected={fields.includes(one)}
                onChange={(isOn) => {
                  setFields(isOn ? [...fields, one] : fields.filter((other) => other !== one))
                  changed()
                }}
              >
                <span>
                  {name}{' '}
                  <span className={css.small}>
                    {cards === 1 ? '1 question' : `${cards} questions`}
                  </span>
                </span>
              </Check>
            ))}
            {wasSent && fields.length === 0 && (
              <p role="alert" className={css.problem}>
                Choose at least one topic.
              </p>
            )}
          </fieldset>
        )}
        <RadioGroup
          className={css.choices}
          value={length}
          onChange={(value) => {
            setLength(value as Length)
            changed()
          }}
        >
          <Label className={field.label}>Length</Label>
          {lengths.map((one) => (
            <Radio key={one.length} value={one.length} className={field.check}>
              <span className={field.round} />
              <span>
                {lengthNames[one.length]}{' '}
                <span className={css.small}>
                  {type === 'coding' ? 'One problem' : `${one.questions} questions`}, {one.minutes}{' '}
                  minutes
                </span>
              </span>
            </Radio>
          ))}
        </RadioGroup>
        <div className={css.actions}>
          <Button look="main" type="submit" isPending={create.isPending}>
            Go to the interview
          </Button>
        </div>
        <Wrong error={create.error} />
      </form>
    </Sheet>
  )
}

const states: Record<Line['state'], string> = {
  ready: 'Not started',
  listening: 'Open',
  thinking: 'Open',
  finishing: 'Finished, the report is not complete',
  scored: 'Finished',
}

function Row({ interview }: { interview: Line }) {
  const { id, type, state, skills, scores, created_at, ends_at } = interview
  const queries = useQueryClient()
  const remove = useMutation({
    mutationFn: () =>
      done(api.DELETE('/api/interviews/{interview}', { params: { path: { interview: id } } })),
    onSuccess: () => queries.invalidateQueries({ queryKey: ['interviews'] }),
  })
  const isRunning = !isOver(interview)
  const name = type === 'concepts' ? [...new Set(skills)].join(', ') : types[type].name
  const numbers = scores
    .map(({ skill, score }) => `${skill} ${score === null ? 'without a score' : `${score} of 5`}`)
    .join(', ')
  return (
    <li className={css.row}>
      <span className={css.rowText}>
        <Link to="/interviews/$interview" params={{ interview: id }} className={css.rowLink}>
          {name}
        </Link>
        <span className={css.small}>
          {dayOf(created_at)}. {states[state]}
          {isRunning && `, until ${dayOf(ends_at)}`}.{numbers && ` ${numbers}.`}
        </span>
      </span>
      <Confirm
        label="Delete"
        name={`Delete ${name}, ${dayOf(created_at)}`}
        question="The questions and your answers go away at once. Nobody can bring them back."
        yes="Delete interview"
        run={() => remove.mutate()}
        isPending={remove.isPending}
        error={remove.error}
      />
    </li>
  )
}
