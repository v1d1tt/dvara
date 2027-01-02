import { type ReactNode, useId } from 'react'
import { FieldError, Label, Text, TextArea, TextField } from 'react-aria-components'
import * as css from './Field.css'

type AreaProps = {
  id?: string
  label: string
  help?: ReactNode
  value: string
  onChange: (value: string) => void
  maxLength?: number
  rows?: number
  autoFocus?: boolean
  isReadOnly?: boolean
}

/** A field for some lines of text. It grows with the text where the browser can do that. */
export function Area({ id, label, help, rows = 2, ...props }: AreaProps) {
  return (
    // The id of the field goes to the textarea, so that a line of the list can lead here.
    <TextField {...props} {...(id && { id })} className={css.field}>
      <Label className={css.label}>{label}</Label>
      <TextArea rows={rows} className={css.area} />
      {help && (
        <Text slot="description" className={css.help}>
          {help}
        </Text>
      )}
      <FieldError className={css.problem} />
    </TextField>
  )
}

type ChoiceProps = {
  id?: string
  label: string
  help?: string
  value: string
  onChange: (value: string) => void
  disabled?: boolean
  children: ReactNode
}

/** One of some values: the choice of the browser, which every keyboard knows. */
export function Choice({ id, label, help, value, onChange, disabled, children }: ChoiceProps) {
  const ownId = useId()
  return (
    <div className={css.field}>
      <label className={css.label} htmlFor={id ?? ownId}>
        {label}
      </label>
      <select
        id={id ?? ownId}
        className={css.select}
        aria-describedby={help && `${id ?? ownId}-help`}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      >
        {children}
      </select>
      {help && (
        <span id={`${id ?? ownId}-help`} className={css.help}>
          {help}
        </span>
      )}
    </div>
  )
}
