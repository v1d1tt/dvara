import { style } from '@vanilla-extract/css'
import { text } from './text'
import { vars } from './theme.css'

const phone = '(max-width: 620px)'

export const field = style({ display: 'grid', gap: 6, justifyItems: 'start' })

export const label = style({ fontWeight: 500 })

export const input = style({
  ...text('body'),
  width: '100%',
  minHeight: 44,
  padding: '0 12px',
  border: `1px solid ${vars.color.field}`,
  borderRadius: vars.rounded.button,
  background: vars.color.sheet,
  color: vars.color.ink,
  selectors: { '&[data-invalid]': { borderColor: vars.color.alert } },
  // Safari on the iPhone zooms into fields with smaller text.
  '@media': { [phone]: { fontSize: '1rem' } },
})

/** For some lines of text. It grows with them where the browser can do that. */
export const area = style([
  input,
  { padding: '10px 12px', resize: 'vertical', fieldSizing: 'content', minHeight: 44 },
])

export const select = style([input, { width: 'auto', minWidth: '12rem', maxWidth: '100%' }])

export const help = style({ ...text('small'), color: vars.color.soft })

export const problem = style({ ...text('small'), color: vars.color.alert })

export const check = style({
  display: 'flex',
  alignItems: 'center',
  gap: 12,
  minHeight: 44,
  cursor: 'pointer',
  borderRadius: vars.rounded.button,
  selectors: {
    '&[data-focus-visible]': { outline: `2px solid ${vars.color.main}`, outlineOffset: '3px' },
    '&[data-disabled]': { color: vars.color.soft, cursor: 'default' },
  },
})

export const box = style({
  display: 'grid',
  placeItems: 'center',
  flex: 'none',
  width: 20,
  height: 20,
  border: `1px solid ${vars.color.field}`,
  borderRadius: 6,
  background: vars.color.sheet,
  color: vars.color['on-main'],
  selectors: {
    '&[data-selected]': { background: vars.color.main, borderColor: vars.color.main },
  },
})

/** The round box of a choice where only one is possible. */
export const round = style({
  flex: 'none',
  width: 20,
  height: 20,
  border: `1px solid ${vars.color.field}`,
  borderRadius: '50%',
  background: vars.color.sheet,
  selectors: {
    [`${check}[data-selected] &`]: { borderColor: vars.color.main, borderWidth: 6 },
  },
})
