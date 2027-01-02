import { style } from '@vanilla-extract/css'
import { deep } from '../../ui/pairs.css'
import { text } from '../../ui/text'
import { vars } from '../../ui/theme.css'

const phone = '(max-width: 620px)'
const still = '(prefers-reduced-motion: reduce)'
const calm = 'cubic-bezier(0.2, 0, 0, 1)'

/** What a screen reader says and nobody sees. */
export const spoken = style({
  position: 'absolute',
  width: 1,
  height: 1,
  overflow: 'hidden',
  clipPath: 'inset(50%)',
  whiteSpace: 'nowrap',
})

export const heading = style({ ...text('heading'), padding: '30px 0 12px' })

export const note = style({ paddingBottom: 12, maxWidth: '62ch' })

// The cards

export const card = style({
  color: vars.color.ink,
  border: '1px solid transparent',
  borderRadius: vars.rounded['skill-card'],
  boxShadow: vars.shadow.lift,
  selectors: { '& + &': { marginTop: 9 } },
})

export const head = style({
  ...text('heading'),
  display: 'flex',
  alignItems: 'center',
  gap: 16,
  width: '100%',
  minHeight: 54,
  padding: '8px 22px',
  border: 'none',
  borderRadius: 'inherit',
  background: 'none',
  color: 'inherit',
  textAlign: 'start',
  cursor: 'pointer',
  WebkitTapHighlightColor: 'transparent',
  '@media': { [phone]: { paddingInline: 18 } },
})

export const name = style({ flexGrow: 1, minWidth: 0, overflowWrap: 'anywhere' })

export const dots = style({
  display: 'flex',
  gap: 5,
  marginRight: 36,
  '@media': { [phone]: { display: 'none' } },
})

const dot = style({ width: 9, height: 9, borderRadius: '50%', border: '1.5px solid currentColor' })
export const empty = style([dot, { color: vars.color.soft }])
export const full = style([dot, { color: vars.color.soft, background: 'currentColor' }])

export const score = style({
  ...text('body'),
  flex: 'none',
  minWidth: 42,
  textAlign: 'end',
  fontVariantNumeric: 'tabular-nums',
})

/** Below the score of the code, also while the card is closed. */
export const tests = style({
  ...text('small'),
  padding: '0 22px 14px',
  '@media': { [phone]: { paddingInline: 18 } },
})

export const panel = style({
  height: 'var(--disclosure-panel-height)',
  overflow: 'clip',
  transition: `height 380ms ${calm}`,
  '@media': { [still]: { transition: 'none' } },
})

export const room = style({ padding: '0 9px 9px', perspective: 1400 })

export const sheet = style({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr)',
  gap: 18,
  padding: '20px 22px 22px',
  borderRadius: vars.rounded.sheet,
  background: vars.color.sheet,
  overflowWrap: 'anywhere',
  '@media': { [phone]: { padding: '16px 14px 18px' } },
})

/** Two lines stay free while the writer works, so the card does not jump. */
export const reason = style({ minHeight: '3.2em', maxWidth: '65ch' })

export const one = style({ display: 'grid', gap: 10, maxWidth: '65ch' })

export const question = style({ ...text('subheading') })

export const label = style({ ...text('subheading'), paddingTop: 4 })

export const small = style({ ...text('small'), color: vars.color.soft })

export const list = style({ display: 'grid', gap: 12, listStyle: 'none', padding: 0 })

/** The words of the person. They lead to their place in the transcript. */
export const quote = style({
  color: 'inherit',
  textDecorationColor: vars.color.field,
  textDecorationThickness: 1,
  textUnderlineOffset: 4,
  selectors: { '&:hover': { textDecorationColor: 'currentColor' } },
})

export const turn = style({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: '10px 16px',
})

export const line = style({ borderTop: `1px solid ${vars.color.line}`, paddingTop: 16 })

// The transcript

/** A sentence that proves a point. The line under it says so without the colour. */
export const proof = style({
  color: 'inherit',
  background: `color-mix(in oklch, ${deep} 55%, transparent)`,
  textDecoration: `underline 1.5px ${vars.color.soft}`,
  textUnderlineOffset: 4,
  boxDecorationBreak: 'clone',
  borderRadius: 3,
})

export const falseClaim = style({
  color: 'inherit',
  background: 'none',
  textDecoration: `underline dashed 1.5px ${vars.color.soft}`,
  textUnderlineOffset: 4,
})

/** The code of an answer. Long lines scroll in their own box. */
export const code = style({ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 6 })

export const lines = style({
  ...text('code'),
  maxHeight: 420,
  overflow: 'auto',
  padding: '10px 0',
  borderRadius: 6,
  background: vars.color['page-top'],
})

export const codeLine = style({ display: 'flex', width: 'max-content', minWidth: '100%' })

export const lineNumber = style({
  flex: 'none',
  width: 44,
  paddingRight: 12,
  textAlign: 'end',
  color: vars.color.soft,
  userSelect: 'none',
})

export const plainLine = style({ whiteSpace: 'pre', tabSize: 4, paddingRight: 12 })

export const markedLine = style([plainLine, proof, { borderRadius: 0 }])

/** The place where a quote led to. */
export const here = style({
  borderRadius: 3,
  outline: `2px solid ${vars.color.main}`,
  outlineOffset: 2,
})

// The picture of the depth

export const plot = style({
  display: 'grid',
  gridTemplateColumns: 'auto minmax(0, 1fr)',
  columnGap: 12,
})

export const levels = style({
  ...text('small'),
  display: 'grid',
  gridAutoRows: 34,
  alignItems: 'center',
  color: vars.color.soft,
  listStyle: 'none',
  padding: 0,
})

export const picture = style({ width: '100%', display: 'block', overflow: 'visible' })

export const band = style({ fill: vars.color['page-bottom'] })
export const grid = style({ stroke: vars.color.line, strokeWidth: 1 })
export const joint = style({ stroke: vars.color.main, strokeWidth: 2 })
export const mark = style({ fill: vars.color.main, stroke: vars.color.sheet, strokeWidth: 2 })
export const hollow = style({ fill: vars.color.sheet, stroke: vars.color.field, strokeWidth: 1.5 })
export const target = style({ fill: 'transparent' })
export const number = style({
  ...text('small'),
  fill: vars.color.soft,
  textAnchor: 'middle',
  fontVariantNumeric: 'tabular-nums',
})

export const open = style({
  ...text('small'),
  width: 'fit-content',
  minHeight: 44,
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  cursor: 'pointer',
  textDecoration: 'underline',
  textUnderlineOffset: 3,
  color: vars.color.main,
})

export const table = style({
  ...text('small'),
  width: '100%',
  borderCollapse: 'collapse',
  textAlign: 'start',
})

export const cell = style({
  padding: '8px 12px 8px 0',
  borderBottom: `1px solid ${vars.color.line}`,
  textAlign: 'start',
  fontWeight: 'inherit',
  overflowWrap: 'anywhere',
})

/** It keeps its line when the words go away, so nothing below it moves. */
export const status = style({ minHeight: '1.6em' })

export const gap = style({ marginTop: 20 })
