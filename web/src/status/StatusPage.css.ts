import { style } from '@vanilla-extract/css'
import { text } from '../ui/text'
import { vars } from '../ui/theme.css'

const phone = '(max-width: 620px)'

export const row = style({
  display: 'grid',
  gridTemplateColumns: '7rem 1fr',
  gap: '2px 16px',
  padding: '14px 0',
  borderBottom: `1px solid ${vars.color.line}`,
  '@media': { [phone]: { gridTemplateColumns: '5.5rem 1fr' } },
})

export const rowName = style({ fontWeight: 500 })

export const detail = style({
  ...text('small'),
  display: 'block',
  color: vars.color.soft,
  fontVariantNumeric: 'tabular-nums',
  overflowWrap: 'anywhere',
})
