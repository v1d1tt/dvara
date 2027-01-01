import type { ReactNode } from 'react'
import {
  CheckboxButton,
  CheckboxField,
  FieldError,
  Input,
  Label,
  Text,
  TextField,
  type TextFieldProps,
} from 'react-aria-components'
import * as css from './Field.css'

type Props = Omit<TextFieldProps, 'className' | 'style' | 'children'> & {
  label: string
  help?: ReactNode
  /** What is wrong and what to do. It also marks the field as wrong. */
  problem?: string | undefined
}

export function Field({ label, help, problem, ...props }: Props) {
  return (
    <TextField
      {...props}
      isInvalid={Boolean(problem)}
      validationBehavior="aria"
      className={css.field}
    >
      <Label className={css.label}>{label}</Label>
      <Input className={css.input} />
      {help && (
        <Text slot="description" className={css.help}>
          {help}
        </Text>
      )}
      <FieldError className={css.problem}>{problem}</FieldError>
    </TextField>
  )
}

type CheckProps = {
  isSelected: boolean
  onChange: (value: boolean) => void
  children: ReactNode
  problem?: string | undefined
}

export function Check({ children, problem, ...props }: CheckProps) {
  return (
    <CheckboxField
      {...props}
      isInvalid={Boolean(problem)}
      validationBehavior="aria"
      className={css.field}
    >
      <CheckboxButton className={css.check}>
        {({ isSelected }) => (
          <>
            <span className={css.box} data-selected={isSelected || undefined}>
              {isSelected && (
                <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
                  <path
                    d="M3 8.5 6.5 12 13 4.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              )}
            </span>
            {children}
          </>
        )}
      </CheckboxButton>
      <FieldError className={css.problem}>{problem}</FieldError>
    </CheckboxField>
  )
}
