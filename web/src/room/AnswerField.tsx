import { type RefObject, useLayoutEffect, useRef } from 'react'
import { FieldError, Label, TextArea, TextField } from 'react-aria-components'
import { type Draft, pasted, typed } from './draft'
import * as css from './Room.css'

const MOST_CHARACTERS = 8000

/** What is wrong with an answer before it is sent, or nothing. */
export function problemWith(text: string): string | undefined {
  // The server counts a sign as one, also when JavaScript needs two parts for it.
  const over = [...text.trim()].length - MOST_CHARACTERS
  if (over > 0) return `Use at most 8,000 characters. Your answer has ${over} more.`
  return text.trim() ? undefined : 'Write an answer, or skip the question.'
}

type Props = {
  ref: RefObject<HTMLTextAreaElement | null>
  draft: Draft
  change: (next: (draft: Draft) => Draft) => void
  /** The question. A screen reader says it when the field gets the focus. */
  describedBy: string
  isReadOnly: boolean
  /** The person tried to send a text with a problem. */
  wasSent: boolean
  send: () => void
  /** The person speaks. The field still takes keys, to correct a word. */
  isSpoken: boolean
  /** The number of the first spoken piece without a text. */
  firstOpen: number | undefined
}

export function AnswerField({ ref, draft, change, describedBy, ...props }: Props) {
  const { isReadOnly, wasSent, send, isSpoken, firstOpen } = props
  const problem = wasSent ? problemWith(draft.text) : undefined
  useSameCursor(ref, draft.pieces)
  return (
    <TextField
      // By voice, the space key ends the answer. In the field it is a letter.
      autoFocus={!isSpoken}
      className={css.answer}
      value={draft.text}
      onChange={(text) => change((old) => typed(old, text, Date.now()))}
      onPaste={(event) => {
        const { length } = event.clipboardData?.getData('text') ?? ''
        change((old) => pasted(old, length))
      }}
      isReadOnly={isReadOnly}
      isInvalid={Boolean(problem)}
      validationBehavior="aria"
      aria-describedby={describedBy}
    >
      <Label className={css.label}>Your answer</Label>
      <TextArea
        ref={ref}
        className={css.field}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey)) return
          event.preventDefault()
          send()
        }}
      />
      {firstOpen ? (
        <p key={firstOpen} className={css.onTheWay}>
          More text is on its way.
        </p>
      ) : (
        <p className={css.keys}>
          {isSpoken ? 'The space key ends your answer.' : 'Ctrl or Cmd with Enter sends it.'}
        </p>
      )}
      <FieldError className={css.problem}>{problem}</FieldError>
    </TextField>
  )
}

/** New spoken words come at the end. A person who corrects a word keeps the place of the cursor. */
function useSameCursor(ref: RefObject<HTMLTextAreaElement | null>, pieces: number) {
  const place = useRef([0, 0])
  const last = useRef(pieces)
  useLayoutEffect(() => {
    const field = ref.current
    if (!field) return
    if (last.current !== pieces && document.activeElement === field) {
      field.setSelectionRange(place.current[0] ?? 0, place.current[1] ?? 0)
    }
    last.current = pieces
    const look = () => {
      place.current = [field.selectionStart, field.selectionEnd]
    }
    look()
    document.addEventListener('selectionchange', look)
    return () => document.removeEventListener('selectionchange', look)
  }, [ref, pieces])
}
