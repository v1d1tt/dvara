import { globalStyle, style } from '@vanilla-extract/css'
import { choices } from '../ui/Page.css'
import { vars } from '../ui/theme.css'

export const level = style({
  height: 8,
  borderRadius: 4,
  overflow: 'hidden',
  background: vars.color.line,
})

export const levelNow = style({
  height: '100%',
  borderRadius: 4,
  background: vars.color.main,
  transformOrigin: 'left',
  transform: 'scaleX(var(--level, 0))',
})

export const voices = style([choices, { gap: 8 }])

/** A voice with its button. The name takes the free place. */
export const voice = style({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 12,
})

globalStyle(`${voice} > button`, { flexShrink: 0 })
