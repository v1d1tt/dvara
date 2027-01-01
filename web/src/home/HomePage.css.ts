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

export const facts = style({ marginTop: 10, maxWidth: '62ch' })

export const actions = style({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: '10px 18px',
  marginTop: 20,
})

export const note = style({ marginTop: 14 })

export const below = style({ marginTop: 20 })
