import { useMutation } from '@tanstack/react-query'
import { Link as RouterLink } from '@tanstack/react-router'
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react'
import { api, dataOf } from '../../api/client'
import { momentOf } from '../../teams/queries'
import { Button } from '../../ui/Button'
import { Check, Field } from '../../ui/Field'
import { Wrong } from '../../ui/Loaded'
import { PageTitle, Sheet } from '../../ui/Page'
import * as page from '../../ui/Page.css'
import type { Link } from './CandidatePage'

type Props = {
  token: string
  link: Link
  onYes: (link: Link) => void
  /** The button to say no. */
  no: ReactNode
}

/** Two pages before the interview: what it is, and then the consent. */
export function Welcome(props: Props) {
  const [step, setStep] = useState<'start' | 'consent'>('start')
  const top = useRef<HTMLDivElement>(null)
  const first = useRef(true)
  // The next page begins at its top, also for a screen reader.
  useEffect(() => {
    if (first.current) first.current = false
    else {
      window.scrollTo(0, 0)
      if (step) top.current?.focus()
    }
  }, [step])
  return (
    <div ref={top} tabIndex={-1} style={{ outline: 'none' }}>
      {step === 'start' ? (
        <Start {...props} goOn={() => setStep('consent')} />
      ) : (
        <Consent {...props} goBack={() => setStep('start')} />
      )}
    </div>
  )
}

function Start({ link, no, goOn }: Props & { goOn: () => void }) {
  const count = link.questions === 1 ? 'One question' : `${link.questions} questions`
  return (
    <>
      <PageTitle note={`${link.team_name} invites you to an interview with Dvara.`}>
        {link.title}
      </PageTitle>
      <Sheet title="The interview">
        <ul className={page.list}>
          <li>A computer asks the questions. You speak or you type.</li>
          <li>
            {count} about: {link.skills.join(', ')}.
          </li>
          <li>
            It takes at most {link.minutes} minutes. You can take a break after each answer, and you
            can change the device.
          </li>
          <li>Your link works until {momentOf(link.ends_at)}.</li>
          {link.asks_about_cv && (
            <li>Some questions are about your own work. You can add your CV, if you want.</li>
          )}
          <li>
            Use a new version of Chrome, Edge, Firefox or Safari. To speak, you need a microphone.
          </li>
        </ul>
        {link.contact_line && <p>Do you have a question? {link.contact_line}</p>}
        <div>
          <Button look="main" onPress={goOn}>
            Go on
          </Button>
        </div>
        <p className={page.small}>Next you read what we save. The interview does not start yet.</p>
      </Sheet>
      <Sheet title="If you do not want this interview">{no}</Sheet>
    </>
  )
}

function Consent({ token, link, onYes, no, goBack }: Props & { goBack: () => void }) {
  const { consent } = link
  const [name, setName] = useState('')
  const [agrees, setAgrees] = useState(false)
  const [wasSent, setSent] = useState(false)
  const yes = useMutation({
    mutationFn: () => {
      const body = { token, name, version: consent.version, agree: true as const }
      return dataOf(api.POST('/api/candidate/consent', { body }))
    },
    onSuccess: onYes,
  })

  function send(event: FormEvent) {
    event.preventDefault()
    setSent(true)
    if (name.trim() && agrees) yes.mutate()
  }

  return (
    <>
      <PageTitle note={`Until you agree, ${link.team_name} sees only that you opened the link.`}>
        Before you say yes
      </PageTitle>
      {consent.parts.map(({ title, lines }) => (
        <Sheet key={title} title={title}>
          <ul className={page.list}>
            {lines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </Sheet>
      ))}
      <Sheet title="Your yes">
        <form onSubmit={send} className={page.form} noValidate>
          <Field
            label="Your name"
            help="The team sees it. The AI does not get it."
            value={name}
            onChange={setName}
            maxLength={80}
            autoComplete="name"
            problem={wasSent && !name.trim() ? 'Write your name.' : undefined}
          />
          <Check
            isSelected={agrees}
            onChange={setAgrees}
            problem={wasSent && !agrees ? 'Without your yes there is no interview.' : undefined}
          >
            {consent.agree}
          </Check>
          <div className={page.actions}>
            <Button look="main" type="submit" isPending={yes.isPending}>
              I agree
            </Button>
            <Button look="light" onPress={goBack}>
              Back
            </Button>
          </div>
          <Wrong error={yes.error} />
          <p className={page.small}>
            This text is from {consent.version}. More about your data is on the{' '}
            <RouterLink to="/privacy" target="_blank" className={page.link}>
              privacy page
            </RouterLink>
            .
          </p>
        </form>
      </Sheet>
      <Sheet title="If you do not want this interview">{no}</Sheet>
    </>
  )
}
