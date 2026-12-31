import { Button as AriaButton, type ButtonProps } from 'react-aria-components'
import { button } from './Button.css'

type Props = Omit<ButtonProps, 'className' | 'style'> & {
  /** One main button on a page. All others are light. */
  look: keyof typeof button
}

export function Button({ look, ...props }: Props) {
  return <AriaButton {...props} className={button[look]} />
}
