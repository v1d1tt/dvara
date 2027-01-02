import { type FormEvent, useState } from 'react'
import { api, dataOf } from '../../api/client'
import { Choice } from '../../ui/Area'
import { Button } from '../../ui/Button'
import { Field } from '../../ui/Field'
import { Wrong } from '../../ui/Loaded'
import { Sheet } from '../../ui/Page'
import * as css from '../../ui/Page.css'
import { type Profile, useChange } from './queries'

const levels = { internship: 'Internship', graduate: 'First job', experienced: 'With experience' }
const minutes = [10, 15, 20, 30, 45, 60, 90, 120]

const textsOf = ({ interview_date, level, minutes_per_day }: Profile) => ({
  date: interview_date ?? '',
  level: level ?? '',
  minutes: minutes_per_day ? String(minutes_per_day) : '',
})

export function PlanPart({ profile }: { profile: Profile }) {
  // It starts with what is saved. After that a fresh answer of the server takes no typed text away.
  const [texts, setTexts] = useState(() => textsOf(profile))
  const saved = textsOf(profile)
  const isDirty = (Object.keys(saved) as (keyof typeof saved)[]).some(
    (name) => saved[name] !== texts[name],
  )
  const save = useChange(() =>
    dataOf(
      api.PUT('/api/practice/plan', {
        body: {
          interview_date: texts.date || null,
          level: (texts.level || null) as Profile['level'],
          minutes_per_day: Number(texts.minutes) || null,
        },
      }),
    ),
  )
  const set = (change: Partial<typeof texts>) => {
    setTexts({ ...texts, ...change })
    save.reset()
  }
  function send(event: FormEvent) {
    event.preventDefault()
    save.mutate(undefined)
  }
  return (
    <Sheet title="Your plan">
      <form onSubmit={send} className={css.form} noValidate>
        <Field
          label="Day of the interview"
          type="date"
          value={texts.date}
          onChange={(date) => set({ date })}
        />
        <Choice
          label="Level"
          help="Questions of this level come first."
          value={texts.level}
          onChange={(level) => set({ level })}
        >
          <option value="">Not chosen</option>
          {Object.entries(levels).map(([level, name]) => (
            <option key={level} value={level}>
              {name}
            </option>
          ))}
        </Choice>
        <Choice
          label="Time for practice each day"
          value={texts.minutes}
          onChange={(value) => set({ minutes: value })}
        >
          <option value="">Not chosen</option>
          {minutes.map((one) => (
            <option key={one} value={one}>
              {one} minutes
            </option>
          ))}
        </Choice>
        <div className={css.actions}>
          <Button look="light" type="submit" isPending={save.isPending}>
            Save the plan
          </Button>
          <span role="status">{isDirty ? 'Not saved yet.' : save.isSuccess ? 'Saved.' : ''}</span>
        </div>
        <Wrong error={save.error} />
      </form>
    </Sheet>
  )
}
