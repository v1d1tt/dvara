import { useMutation, useQueryClient } from '@tanstack/react-query'
import { type FormEvent, useEffect, useState } from 'react'
import { api } from '../api/client'
import { Area } from '../ui/Area'
import { Button } from '../ui/Button'
import { Check, Field } from '../ui/Field'
import { Wrong } from '../ui/Loaded'
import { Sheet } from '../ui/Page'
import * as page from '../ui/Page.css'
import { Conflict } from './Conflict'
import { type Opening, openingQuery, openingsQuery, savedOf } from './queries'

const textsOf = (opening: Opening) => ({
  title: opening.title,
  description: opening.description,
  contact_line: opening.contact_line,
  next_steps: opening.next_steps,
  camera: opening.camera,
})

type Texts = ReturnType<typeof textsOf>

const differ = (a: Texts, b: Texts) =>
  (Object.keys(a) as (keyof Texts)[]).some((name) => a[name] !== b[name])

/** The texts of an opening. They are saved apart from the guide, with their own version. */
export function Details({
  opening,
  onDirty,
}: {
  opening: Opening
  onDirty: (is: boolean) => void
}) {
  const queries = useQueryClient()
  const [saved, setSaved] = useState(() => ({ version: opening.version, texts: textsOf(opening) }))
  const [texts, setTexts] = useState(saved.texts)
  const [newest, setNewest] = useState<Opening | null>(null)
  const [aside, setAside] = useState<Texts | null>(null)
  const isDirty = differ(texts, saved.texts)

  useEffect(() => onDirty(isDirty), [isDirty, onDirty])

  useEffect(() => {
    if (isDirty || opening.version <= saved.version) return
    setSaved({ version: opening.version, texts: textsOf(opening) })
    setTexts(textsOf(opening))
  }, [opening, isDirty, saved.version])

  const save = useMutation({
    mutationFn: (change: Partial<Texts> & { version: number; state?: Opening['state'] }) =>
      savedOf(
        api.PATCH('/api/openings/{opening}', {
          params: { path: { opening: opening.id } },
          body: change,
        }),
      ),
    onSuccess: ({ opening: answer, isNewer }, sent) => {
      if (isNewer) return setNewest(answer)
      queries.setQueryData(openingQuery(opening.id).queryKey, answer)
      queries.invalidateQueries({ queryKey: openingsQuery(opening.team_id).queryKey })
      setNewest(null)
      setSaved({ version: answer.version, texts: textsOf(answer) })
      // Closing the opening sends no text, so typed text stays.
      if (sent.title !== undefined) setTexts(textsOf(answer))
    },
  })

  const set = (values: Partial<Texts>) => {
    setTexts((old) => ({ ...old, ...values }))
    save.reset()
  }

  function send(event: FormEvent) {
    event.preventDefault()
    if (texts.title.trim()) save.mutate({ version: saved.version, ...texts })
  }

  return (
    <Sheet title="The opening">
      <form onSubmit={send} className={page.form} noValidate>
        <Field
          label="Title of the job"
          value={texts.title}
          onChange={(title) => set({ title })}
          maxLength={120}
          autoComplete="off"
          problem={texts.title.trim() ? undefined : 'Write the title of the job.'}
        />
        <Area
          label="Job description"
          value={texts.description}
          onChange={(description) => set({ description })}
          maxLength={10_000}
          rows={6}
        />
        <Field
          label="Contact line"
          value={texts.contact_line}
          onChange={(contact_line) => set({ contact_line })}
          maxLength={200}
        />
        <Area
          label="What happens next"
          value={texts.next_steps}
          onChange={(next_steps) => set({ next_steps })}
          maxLength={1000}
        />
        <Check isSelected={texts.camera} onChange={(camera) => set({ camera })}>
          Ask the candidate for a camera check
        </Check>
        {newest ? (
          <Conflict
            what="this opening"
            by={newest.saved_by}
            at={newest.saved_at}
            isPending={save.isPending}
            take={() => {
              queries.setQueryData(openingQuery(opening.id).queryKey, newest)
              setAside(texts)
              setSaved({ version: newest.version, texts: textsOf(newest) })
              setTexts(textsOf(newest))
              setNewest(null)
              save.reset()
            }}
            keep={() => {
              setSaved({ version: newest.version, texts: textsOf(newest) })
              save.mutate({ version: newest.version, ...texts })
            }}
          />
        ) : (
          <div className={page.actions}>
            <Button look="light" type="submit" isPending={save.isPending}>
              Save the texts
            </Button>
            <Button
              look="light"
              onPress={() =>
                save.mutate({
                  version: saved.version,
                  state: opening.state === 'open' ? 'closed' : 'open',
                })
              }
            >
              {opening.state === 'open' ? 'Close the opening' : 'Open it again'}
            </Button>
            <span role="status">
              {save.isSuccess && !save.data.isNewer && !isDirty && 'Saved.'}
              {isDirty && 'Not saved yet.'}
            </span>
            {aside && (
              <Button
                look="light"
                onPress={() => {
                  setTexts(aside)
                  setAside(null)
                }}
              >
                Bring back my text
              </Button>
            )}
          </div>
        )}
        <Wrong error={save.error} />
      </form>
    </Sheet>
  )
}
