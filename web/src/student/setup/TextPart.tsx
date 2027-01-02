import { useState } from 'react'
import { FileTrigger } from 'react-aria-components'
import { api, dataOf } from '../../api/client'
import { dayOf } from '../../teams/queries'
import { Area } from '../../ui/Area'
import { Button } from '../../ui/Button'
import { Confirm } from '../../ui/Confirm'
import { Wrong } from '../../ui/Loaded'
import { Sheet } from '../../ui/Page'
import * as css from '../../ui/Page.css'
import { contactsIn, withoutContacts } from './contacts'
import { Facts } from './Facts'
import { MOST_PAGES, PdfProblem, type PdfTrouble, textOf } from './pdf'
import { type Profile, useChange } from './queries'

const MOST = { cv: 20_000, job: 10_000 }

const troubles: Record<PdfTrouble, string> = {
  not_pdf: 'This file is not a PDF. Choose a PDF, or paste the text of your CV below.',
  password:
    'This PDF has a password, so we cannot read it. Save a copy without a password, or paste the text below.',
  too_many_pages: `This PDF has more than ${MOST_PAGES} pages. Choose a CV, or paste only the part about your work below.`,
  too_large: 'This PDF is larger than 20 MB. Paste the text of your CV below.',
  no_text:
    'This PDF holds only a picture of the text, as a scan does. Save the CV as a PDF from your text program, or paste the text below.',
  broken: 'This PDF is broken, so we cannot read it. Save it again, or paste the text below.',
}

type Props = { profile: Profile; text: string; setText: (text: string) => void }

export function CvPart({ profile, text, setText }: Props) {
  return (
    <Part
      part="cv"
      title="Your CV"
      name="your CV"
      readAt={profile.cv_read_at}
      profile={profile}
      text={text}
      setText={setText}
      label="Text of your CV"
      help="Read it and delete what you do not want to send. Only this text goes to our server, never the PDF."
      gone="All facts from your CV go away, also those that you wrote."
    >
      <FromPdf text={text} setText={setText} />
    </Part>
  )
}

/** Puts the text of a PDF into the field, and offers to take the contact data out. Candidates use
 * it too. */
export function FromPdf({ text, setText }: Pick<Props, 'text' | 'setText'>) {
  const [trouble, setTrouble] = useState<PdfTrouble | null>(null)
  const [isReading, setReading] = useState(false)
  const contacts = contactsIn(text)

  async function choose(files: FileList | null) {
    const file = files?.[0]
    if (!file) return
    setTrouble(null)
    setReading(true)
    try {
      setText(await textOf(file))
    } catch (error) {
      setTrouble(error instanceof PdfProblem ? error.trouble : 'broken')
    } finally {
      setReading(false)
    }
  }

  return (
    <>
      <p>
        Choose a PDF. Your browser reads it, and the file stays on your computer. You can also paste
        the text.
      </p>
      <div className={css.actions}>
        <FileTrigger acceptedFileTypes={['application/pdf']} onSelect={choose}>
          <Button look="light" isPending={isReading}>
            Choose a PDF
          </Button>
        </FileTrigger>
        <span role="status">{isReading && 'Your browser reads the PDF.'}</span>
      </div>
      {trouble && (
        <p role="alert" className={css.problem}>
          {troubles[trouble]}
        </p>
      )}
      {contacts.length > 0 && (
        <div className={css.ask}>
          <p>
            An interview does not need your phone number, email or address. We found:{' '}
            {contacts.join(', ')}
          </p>
          <div>
            <Button look="light" onPress={() => setText(withoutContacts(text))}>
              Take these out
            </Button>
          </div>
        </div>
      )}
    </>
  )
}

export function JobPart(props: Props) {
  return (
    <Part
      {...props}
      part="job"
      title="The job you want"
      name="the job"
      readAt={props.profile.job_read_at}
      label="Job description"
      help="With it, the questions that fit this job come first."
      gone="All facts from the job description go away, also those that you wrote."
    />
  )
}

type PartProps = Props & {
  part: 'cv' | 'job'
  title: string
  name: string
  readAt: string | null
  label: string
  help: string
  gone: string
  children?: React.ReactNode
}

/** A text that the server reads once for its facts, and the facts below it. */
function Part(props: PartProps) {
  const { part, title, name, readAt, profile, text, setText, label, help, gone, children } = props
  const find = useChange(
    () => {
      const body = { text }
      return dataOf(
        part === 'cv'
          ? api.PUT('/api/practice/cv', { body })
          : api.PUT('/api/practice/job', { body }),
      )
    },
    () => setText(''),
  )
  const remove = useChange(() =>
    dataOf(part === 'cv' ? api.DELETE('/api/practice/cv') : api.DELETE('/api/practice/job')),
  )
  const facts = profile.facts.filter(({ source }) => source === part)
  const isTooLong = text.length > MOST[part]
  return (
    <Sheet title={title}>
      {children}
      <Area label={label} help={help} value={text} onChange={setText} rows={5} />
      {isTooLong && (
        <p role="alert" className={css.problem}>
          This text has {text.length.toLocaleString('en')} characters, and{' '}
          {MOST[part].toLocaleString('en')} is the most. Delete what is not about your work.
        </p>
      )}
      <div className={css.actions}>
        <Button
          look="light"
          isDisabled={!text.trim() || isTooLong}
          isPending={find.isPending}
          onPress={() => find.mutate(undefined)}
        >
          {readAt ? 'Find the facts again' : 'Find the facts'}
        </Button>
        <span role="status">
          {find.isPending && 'This takes about 10 seconds.'}
          {find.isSuccess && !text && 'The facts are saved. The text is not.'}
        </span>
      </div>
      <Wrong error={find.error} />
      {(readAt || facts.length > 0) && (
        <>
          {readAt && <p className={css.small}>Last read on {dayOf(readAt)}.</p>}
          <Facts source={part} name={name} facts={facts} />
          <div className={css.actions}>
            <Confirm
              label={`Delete ${name}`}
              question={gone}
              yes="Delete all of it"
              run={() => remove.mutate(undefined)}
              isPending={remove.isPending}
              error={remove.error}
            />
          </div>
        </>
      )}
    </Sheet>
  )
}
