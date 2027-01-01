import { style } from '@vanilla-extract/css'
import { text } from '../ui/text'
import { vars } from '../ui/theme.css'

const phone = '(max-width: 620px)'

export const intro = style({ display: 'grid', gap: 10, padding: '40px 0 28px' })

// The public home page is the only page with text above 20 px.
export const title = style({ ...text('title'), fontSize: '1.5rem' })

export const lead = style({ maxWidth: '62ch' })

export const card = style({
  borderRadius: vars.rounded['question-card'],
  border: '1px solid transparent',
  padding: '22px 30px 28px',
  background: `linear-gradient(115deg, ${vars.color['sky-a']}, ${vars.color['sky-b']}) border-box`,
  boxShadow: vars.shadow.lift,
  '@media': { [phone]: { padding: '18px 20px 22px' } },
})

export const cardName = style({ ...text('heading'), marginBottom: 18 })

export const sentence = style({
  ...text('question'),
  '@media': { [phone]: { fontSize: '1.0625rem' } },
})

export const way = style({ marginTop: 10 })

export const slip = style({
  margin: '22px -14px -12px',
  padding: '8px 20px 20px',
  borderRadius: vars.rounded.slip,
  border: '1px solid transparent',
  background: `${vars.color.sheet} border-box`,
  boxShadow: vars.shadow.lift,
  '@media': { [phone]: { margin: '22px -8px -10px', padding: '4px 16px 16px' } },
})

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

export const problem = style({ color: vars.color.alert })

export const actions = style({ marginTop: 16 })
