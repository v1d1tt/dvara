import { style } from '@vanilla-extract/css'
import { text } from './text'
import { vars } from './theme.css'

const phone = '(max-width: 620px)'

export const head = style({ display: 'grid', gap: 6, padding: '40px 0 20px' })

export const title = style({ ...text('title'), overflowWrap: 'anywhere' })

export const note = style({ maxWidth: '62ch' })

export const sheet = style({
  display: 'grid',
  gap: 16,
  // A long name must not push the sheet wider than the page.
  gridTemplateColumns: 'minmax(0, 1fr)',
  overflowWrap: 'anywhere',
  padding: '20px 22px 22px',
  border: '1px solid transparent',
  borderRadius: vars.rounded.sheet,
  background: `${vars.color.sheet} border-box`,
  boxShadow: vars.shadow.lift,
  selectors: { '& + &': { marginTop: 14 } },
  '@media': { [phone]: { padding: '16px 16px 18px' } },
})

export const sheetTitle = style(text('heading'))

export const small = style({ ...text('small'), color: vars.color.soft, overflowWrap: 'anywhere' })

export const problem = style({ color: vars.color.alert })

export const link = style({ color: vars.color.main, textUnderlineOffset: '3px' })

export const actions = style({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: 8,
})

/** Rows with a thin line between them. */
export const rows = style({ listStyle: 'none', padding: 0 })

export const row = style({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: '8px 16px',
  minHeight: 44,
  padding: '10px 0',
  selectors: {
    '&:not(:last-child)': { borderBottom: `1px solid ${vars.color.line}` },
  },
})

export const rowText = style({ flex: '1 1 12rem', minWidth: 0, overflowWrap: 'anywhere' })

export const strong = style({ fontWeight: 500 })

/** Text of several parts: privacy, terms. */
export const prose = style({ display: 'grid', gap: 10, maxWidth: '68ch' })

export const list = style({ display: 'grid', gap: 6, paddingInlineStart: 20 })

/** A question that opens inside a sheet. It takes the whole row. */
export const ask = style({ display: 'grid', gap: 10, flex: '1 0 100%' })

export const form = style({ display: 'grid', gap: 16, gridTemplateColumns: 'minmax(0, 1fr)' })

/** A link that is the name of a row. It is as high as a button. */
export const rowLink = style([
  rowText,
  link,
  { display: 'flex', alignItems: 'center', minHeight: 44, marginBlock: -10, fontWeight: 500 },
])

/** A group of boxes to choose from, with its name above. */
export const choices = style({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr)',
  minWidth: 0,
  padding: 0,
  border: 'none',
})

export const legend = style({ padding: 0, fontSize: 'inherit', fontWeight: 500 })
