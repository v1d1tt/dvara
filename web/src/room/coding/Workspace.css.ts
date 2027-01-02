import { style } from '@vanilla-extract/css'
import { text } from '../../ui/text'
import { vars } from '../../ui/theme.css'

const phone = '(max-width: 620px)'

export const sheet = style({
  minWidth: 0,
  border: '1px solid transparent',
  borderRadius: vars.rounded.sheet,
  background: `${vars.color.sheet} border-box`,
  boxShadow: vars.shadow.lift,
})

export const tabs = style({
  display: 'flex',
  gap: 20,
  padding: '0 22px',
  borderBottom: `1px solid ${vars.color.line}`,
  '@media': { [phone]: { paddingInline: 16 } },
})

export const tab = style({
  ...text('heading'),
  display: 'flex',
  alignItems: 'center',
  minHeight: 46,
  color: vars.color.soft,
  cursor: 'pointer',
  outline: 'none',
  borderRadius: 4,
  WebkitTapHighlightColor: 'transparent',
  selectors: {
    '&[data-selected]': { color: vars.color.ink, boxShadow: `inset 0 -2px ${vars.color.main}` },
    '&[data-hovered]': { color: vars.color.ink },
    '&[data-focus-visible]': { outline: `2px solid ${vars.color.main}` },
  },
})

export const panel = style({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr)',
  gap: 12,
  padding: '16px 22px 20px',
  outline: 'none',
  selectors: {
    '&[data-inert]': { display: 'none' },
    '&[data-focus-visible]': { outline: `2px solid ${vars.color.main}` },
  },
  '@media': { [phone]: { padding: '14px 16px 16px' } },
})

export const title = style(text('heading'))

export const part = style({ ...text('subheading'), paddingTop: 8 })

export const small = style({ ...text('small'), color: vars.color.soft })

/** A phone has no such keys. */
export const keys = style({ '@media': { '(pointer: coarse)': { display: 'none' } } })

export const label = style({ ...text('small'), color: vars.color.soft })

export const tools = style({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: '8px 10px',
})

export const select = style({
  ...text('body'),
  height: 44,
  padding: '0 10px',
  border: `1px solid ${vars.color.field}`,
  borderRadius: vars.rounded.button,
  background: vars.color.sheet,
  color: vars.color.ink,
  '@media': { [phone]: { fontSize: '1rem' } },
})

export const saved = style({ ...text('small'), color: vars.color.soft, marginLeft: 'auto' })

export const notice = style({
  display: 'grid',
  gap: 10,
  padding: '12px 14px',
  borderRadius: vars.rounded.button,
  background: vars.color['page-bottom'],
})

/** The editor scrolls inside. It gets the place that the window has. */
export const editor = style({
  height: 'max(260px, 100dvh - 430px)',
  border: `1px solid ${vars.color.field}`,
  borderRadius: vars.rounded.button,
  overflow: 'hidden',
  selectors: {
    '&:focus-within': { outline: `2px solid ${vars.color.main}`, outlineOffset: 2 },
  },
})

export const host = style({ height: '100%' })

export const wait = style({ padding: '10px 12px' })

export const loading = style({ ...text('small'), color: vars.color.soft })

export const progress = style({ verticalAlign: 'middle', width: 120, height: 8 })

export const result = style({
  display: 'grid',
  gap: 10,
  selectors: { '&:empty': { display: 'none' } },
})

export const tests = style({ display: 'grid', gap: 10, listStyle: 'none', padding: 0 })

/** Two texts next to each other, when both fit. */
export const pair = style({
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))',
  gap: '8px 12px',
})

export const box = style({ minWidth: 0 })

export const code = style({
  ...text('code'),
  maxHeight: 220,
  overflow: 'auto',
  padding: '8px 10px',
  borderRadius: 6,
  background: vars.color['page-top'],
  whiteSpace: 'pre',
  tabSize: 4,
})

export const more = style({ display: 'grid', gap: 8 })

export const own = style({ display: 'grid', gap: 8, paddingTop: 4 })

export const input = style({
  ...text('code'),
  minHeight: 88,
  padding: '8px 10px',
  border: `1px solid ${vars.color.field}`,
  borderRadius: vars.rounded.button,
  background: vars.color.sheet,
  color: vars.color.ink,
  resize: 'vertical',
  '@media': { [phone]: { fontSize: '1rem' } },
})
