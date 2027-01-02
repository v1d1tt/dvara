import { style } from '@vanilla-extract/css'
import { input } from '../ui/Field.css'
import { text } from '../ui/text'
import { vars } from '../ui/theme.css'

const phone = '(max-width: 620px)'

export const area = style([
  input,
  { padding: '10px 12px', resize: 'vertical', fieldSizing: 'content', minHeight: 44 },
])

export const select = style([input, { width: 'auto', minWidth: '12rem', maxWidth: '100%' }])

export const minutes = style([input, { width: '6rem', fontVariantNumeric: 'tabular-nums' }])

/** A focused part stays above the bar at the lower edge. */
export const form = style({ display: 'grid', gap: 14, scrollPaddingBottom: 96 })

export const skill = style({
  borderRadius: vars.rounded['skill-card'],
  border: '1px solid transparent',
  boxShadow: vars.shadow.lift,
  padding: 8,
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr)',
  gap: 8,
})

export const skillHead = style({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'end',
  gap: 8,
  padding: '6px 8px 2px',
})

export const skillName = style({ flex: '1 1 14rem', minWidth: 0 })

export const skillSheet = style({
  background: vars.color.sheet,
  borderRadius: vars.rounded.sheet,
  padding: '4px 16px 14px',
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr)',
  gap: 10,
  overflowWrap: 'anywhere',
  '@media': { [phone]: { padding: '4px 12px 12px' } },
})

export const toggle = style({
  ...text('body'),
  display: 'flex',
  alignItems: 'baseline',
  justifyContent: 'space-between',
  gap: 12,
  width: '100%',
  minHeight: 44,
  padding: '10px 4px',
  border: 'none',
  borderRadius: vars.rounded.button,
  background: 'transparent',
  color: vars.color.ink,
  textAlign: 'left',
  cursor: 'pointer',
  overflowWrap: 'anywhere',
  scrollMarginBlock: 96,
  selectors: { '&:hover': { color: vars.color.main } },
})

/** The minutes of a question stay in one line beside its text. */
export const facts = style({ flex: 'none' })

export const question = style({
  selectors: { '& + &': { borderTop: `1px solid ${vars.color.line}` } },
})

export const body = style({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr)',
  gap: 16,
  padding: '4px 4px 18px',
})

export const group = style({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr)',
  minWidth: 0,
  gap: 10,
  margin: 0,
  padding: '12px 0 0',
  border: 'none',
  borderTop: `1px solid ${vars.color.line}`,
})

export const groupName = style({ ...text('subheading'), padding: 0 })

export const table = style({ borderCollapse: 'collapse', width: '100%' })

export const cell = style({
  ...text('small'),
  textAlign: 'left',
  verticalAlign: 'top',
  padding: '6px 10px 6px 0',
  borderBottom: `1px solid ${vars.color.line}`,
})

export const score = style([cell, { width: '4rem', fontVariantNumeric: 'tabular-nums' }])

/** The bar with the save button stays at the lower edge while the guide is longer than the page. */
export const bar = style({
  position: 'sticky',
  bottom: 0,
  zIndex: 1,
  display: 'grid',
  gap: 10,
  padding: '12px 16px',
  borderRadius: vars.rounded.sheet,
  border: '1px solid transparent',
  background: `${vars.color.sheet} border-box`,
  boxShadow: vars.shadow.lift,
})

export const gaps = style({ listStyle: 'none', padding: 0, display: 'grid', gap: 4 })

export const gap = style({
  ...text('body'),
  minHeight: 44,
  padding: 0,
  border: 'none',
  background: 'transparent',
  color: vars.color.main,
  textAlign: 'left',
  textDecoration: 'underline',
  textUnderlineOffset: '3px',
  cursor: 'pointer',
})
