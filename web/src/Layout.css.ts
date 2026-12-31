import { style } from '@vanilla-extract/css'
import { text } from './ui/text'
import { vars } from './ui/theme.css'

const phone = '(max-width: 620px)'

export const bar = style({
  padding: '10px 28px',
  minHeight: 64,
  display: 'flex',
  alignItems: 'center',
  '@media': { [phone]: { padding: '8px 18px', minHeight: 60 } },
})

export const name = style({
  ...text('heading'),
  fontSize: '1rem',
  color: 'inherit',
  textDecoration: 'none',
  borderRadius: vars.rounded.button,
  paddingBlock: 12,
})

export const column = style({
  width: 'min(680px, 100% - 48px)',
  marginInline: 'auto',
  paddingBottom: 72,
  '@media': { [phone]: { width: 'calc(100% - 32px)' } },
})

export const title = style({ ...text('title'), padding: '40px 0 10px' })

export const link = style({ color: vars.color.main, textUnderlineOffset: '3px' })
