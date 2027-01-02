import { type FormEvent, useId, useState } from 'react'
import { api, dataOf, done } from '../../api/client'
import { Area } from '../../ui/Area'
import { Button } from '../../ui/Button'
import { Field } from '../../ui/Field'
import { Wrong } from '../../ui/Loaded'
import * as css from '../../ui/Page.css'
import { type Fact, type Source, useChange } from './queries'

type Props = {
  source: Source
  /** Only for facts about code. */
  repo?: string
  /** For a screen reader: whose facts these are. */
  name: string
  facts: Fact[]
}

const LONGEST = 300

/** The facts of one source. The person can change each one, and their word counts more. */
export function Facts({ source, repo, name, facts }: Props) {
  const [isAdding, setAdding] = useState(false)
  const titleId = useId()
  const add = useChange(
    async (body: Texts) => {
      await done(api.POST('/api/practice/facts', { body: { source, repo: repo ?? null, ...body } }))
      return undefined
    },
    () => setAdding(false),
  )
  return (
    <section aria-labelledby={titleId}>
      <h3 id={titleId} className={css.legend}>
        {facts.length === 0
          ? `No facts from ${name}`
          : `${facts.length} ${facts.length === 1 ? 'fact' : 'facts'} from ${name}`}
      </h3>
      <ul className={css.rows}>
        {facts.map((fact) => (
          <Row key={fact.id} fact={fact} />
        ))}
      </ul>
      {isAdding ? (
        <Form
          isJob={source === 'job'}
          yes="Add the fact"
          send={add.mutate}
          cancel={() => setAdding(false)}
          isPending={add.isPending}
          error={add.error}
        />
      ) : (
        <Button
          look="light"
          aria-label={`Add a fact to ${name}`}
          onPress={() => {
            add.reset()
            setAdding(true)
          }}
        >
          Add a fact
        </Button>
      )}
    </section>
  )
}

function Row({ fact }: { fact: Fact }) {
  const [isOpen, setOpen] = useState(false)
  const params = { path: { fact: fact.id } }
  const change = useChange(
    async (body: Texts) => {
      await dataOf(api.PATCH('/api/practice/facts/{fact}', { params, body }))
      return undefined
    },
    () => setOpen(false),
  )
  const remove = useChange(async () => {
    await done(api.DELETE('/api/practice/facts/{fact}', { params }))
    return undefined
  })
  if (isOpen) {
    return (
      <li className={css.row}>
        <Form
          isJob={fact.source === 'job'}
          start={fact}
          yes="Save the fact"
          send={change.mutate}
          cancel={() => setOpen(false)}
          isPending={change.isPending}
          error={change.error}
        />
      </li>
    )
  }
  const from = [fact.subject, fact.file].filter(Boolean).join(', ')
  return (
    <li className={css.row}>
      <span className={css.rowText}>
        <span>{fact.text}</span>
        <br />
        <span className={css.small}>
          {from && `${from}. `}
          {fact.by_person ? 'In your words.' : `From: '${fact.quote}'`}
        </span>
      </span>
      <span className={css.actions}>
        <Button
          look="light"
          aria-label={`Change: ${fact.text}`}
          onPress={() => {
            change.reset()
            setOpen(true)
          }}
        >
          Change
        </Button>
        <Button
          look="light"
          aria-label={`Delete: ${fact.text}`}
          isPending={remove.isPending}
          onPress={() => remove.mutate(undefined)}
        >
          Delete
        </Button>
      </span>
      <Wrong error={remove.error} />
    </li>
  )
}

type Texts = { subject: string; text: string }
type FormProps = {
  isJob: boolean
  start?: Texts
  yes: string
  send: (texts: Texts) => void
  cancel: () => void
  isPending: boolean
  error: unknown
}

function Form({ isJob, start, yes, send, cancel, isPending, error }: FormProps) {
  const [subject, setSubject] = useState(start?.subject ?? '')
  const [text, setText] = useState(start?.text ?? '')
  function submit(event: FormEvent) {
    event.preventDefault()
    if (text.trim()) send({ subject, text: text.replace(/\s+/g, ' ').trim() })
  }
  return (
    <form onSubmit={submit} className={css.ask} noValidate>
      <Area
        label="Fact"
        autoFocus
        help={
          isJob
            ? 'One thing that the job needs, in one sentence.'
            : 'One thing about your work, in one sentence.'
        }
        value={text}
        onChange={setText}
        maxLength={LONGEST}
      />
      <Field
        label={isJob ? 'Title of the job' : 'Project or job'}
        value={subject}
        onChange={setSubject}
        maxLength={80}
        autoComplete="off"
      />
      <div className={css.actions}>
        <Button look="light" type="submit" isPending={isPending} isDisabled={!text.trim()}>
          {yes}
        </Button>
        <Button look="light" onPress={cancel}>
          Cancel
        </Button>
      </div>
      <Wrong error={error} />
    </form>
  )
}
