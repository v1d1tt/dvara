import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { api, done } from '../../api/client'
import { FromPdf } from '../../student/setup/TextPart'
import { Area } from '../../ui/Area'
import { Button } from '../../ui/Button'
import { Wrong } from '../../ui/Loaded'
import { Sheet } from '../../ui/Page'
import * as page from '../../ui/Page.css'

const MOST = 20_000

/** The CV of a candidate, before the start. Nobody has to add one. */
export function CvSheet({ isSaved }: { isSaved: boolean }) {
  const [text, setText] = useState('')
  const [hasOne, setHasOne] = useState(isSaved)
  const save = useMutation({
    mutationFn: (text: string) => done(api.PUT('/api/candidate/cv', { body: { text } })),
    onSuccess: (_, text) => {
      setHasOne(text !== '')
      setText('')
    },
  })
  const isTooLong = text.length > MOST
  return (
    <Sheet title="Your CV, if you want">
      <p>
        Before a question about your own work, the interviewer can take up a line of your CV. The
        questions are the same without it.
      </p>
      <FromPdf text={text} setText={setText} />
      <Area
        label="Text of your CV"
        help="Read it and delete what you do not want to send. The team may see this text. The AI does not get it."
        value={text}
        onChange={setText}
        rows={4}
      />
      {isTooLong && (
        <p role="alert" className={page.problem}>
          This text has {text.length.toLocaleString('en')} characters, and{' '}
          {MOST.toLocaleString('en')} is the most. Delete what is not about your work.
        </p>
      )}
      <div className={page.actions}>
        <Button
          look="light"
          isDisabled={!text.trim() || isTooLong}
          isPending={save.isPending}
          onPress={() => save.mutate(text)}
        >
          {hasOne ? 'Save this CV in its place' : 'Save the CV'}
        </Button>
        {hasOne && (
          <Button look="light" isDisabled={save.isPending} onPress={() => save.mutate('')}>
            Delete the saved CV
          </Button>
        )}
        <span role="status">
          {hasOne ? 'Your CV is saved.' : save.isSuccess && 'Your CV is deleted.'}
          {text.trim() !== '' && ' This text is not saved yet.'}
        </span>
      </div>
      <Wrong error={save.error} />
    </Sheet>
  )
}
