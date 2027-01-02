import { keyframes, style } from '@vanilla-extract/css'
import { deep } from '../ui/pairs.css'
import { text } from '../ui/text'
import { vars } from '../ui/theme.css'
import { numbers } from '../voice/numbers'

const phone = '(max-width: 620px)'
const low = '(max-height: 700px)'
const lowPhone = `${phone} and (max-height: 700px)`

export const page = style({
  display: 'grid',
  gridTemplateRows: 'auto 1fr auto',
  gridTemplateColumns: 'minmax(0, 1fr)',
  minHeight: '100dvh',
})

export const bar = style({
  padding: '10px 28px',
  minHeight: 64,
  display: 'flex',
  alignItems: 'center',
  gap: 20,
  '@media': { [phone]: { padding: '8px 16px', minHeight: 60, gap: 12 } },
})

export const time = style({
  ...text('small'),
  marginLeft: 'auto',
  color: vars.color.soft,
  fontVariantNumeric: 'tabular-nums',
})

/** The word that the button of the bar loses on a small phone. */
export const wide = style({ '@media': { '(max-width: 374px)': { display: 'none' } } })

const column = {
  width: 'min(680px, 100% - 48px)',
  marginInline: 'auto',
  '@media': { [phone]: { width: 'calc(100% - 32px)' } },
}

export const plain = style({ ...column, paddingBottom: 56 })

export const stack = style({
  ...column,
  alignSelf: 'center',
  padding: '24px 0',
  '@media': {
    [phone]: { width: 'calc(100% - 32px)', alignSelf: 'start', padding: '6px 0 16px' },
    [low]: { padding: '8px 0' },
  },
})

const lying = style({
  border: '1px solid transparent',
  boxShadow: vars.shadow.lift,
  color: vars.color.ink,
})

/** A card that lies above the open one. It shows only its name. */
export const tab = style([
  lying,
  {
    ...text('small'),
    height: 46,
    marginInline: 'auto',
    marginBottom: -12,
    padding: '8px 20px',
    borderRadius: vars.rounded.tab,
    overflow: 'hidden',
    whiteSpace: 'nowrap',
    textOverflow: 'ellipsis',
    selectors: {
      '&:nth-last-child(1)': { width: '97%' },
      '&:nth-last-child(2)': { width: '94%' },
      '&:nth-last-child(3)': { width: '91%' },
    },
    '@media': {
      [lowPhone]: { selectors: { '&:not(:last-child)': { display: 'none' } } },
    },
  },
])

export const tabs = style({ listStyle: 'none', padding: 0 })

export const card = style([
  lying,
  {
    position: 'relative',
    // The wash lies between the colour of the card and its words.
    isolation: 'isolate',
    display: 'flex',
    flexDirection: 'column',
    gap: 12,
    minHeight: 356,
    padding: '22px 30px 28px',
    borderRadius: vars.rounded['question-card'],
    '@media': {
      [phone]: { padding: '16px 20px 20px' },
      [low]: { minHeight: 336 },
    },
  },
])

const wash = style({
  position: 'absolute',
  inset: 0,
  // Behind the words, and inside the round corners.
  zIndex: -1,
  borderRadius: 'inherit',
  opacity: 'calc(0.15 + 0.85 * var(--level, 0))',
  '@media': { '(prefers-reduced-motion: reduce)': { opacity: 0.5 } },
})

/** The colour rises from the lower edge while the person speaks. */
export const washFromBelow = style([
  wash,
  { background: `linear-gradient(to top, ${deep}, transparent 75%)` },
])

export const washFromTop = style([
  wash,
  { background: `linear-gradient(to bottom, ${vars.color.interviewer}, transparent 75%)` },
])

export const head = style({
  display: 'flex',
  alignItems: 'baseline',
  justifyContent: 'space-between',
  gap: 16,
  marginBottom: 6,
})

export const skill = style(text('heading'))

export const place = style({
  ...text('small'),
  flex: 'none',
  color: vars.color.soft,
  fontVariantNumeric: 'tabular-nums',
})

const rise = keyframes({ from: { opacity: 0, transform: 'translateY(6px)' } })
const arrive = keyframes({ from: { opacity: 0, transform: 'translateY(28px)' } })

export const question = style({
  ...text('question'),
  overflowWrap: 'anywhere',
  '@media': { [phone]: { fontSize: '1.0625rem' } },
})

export const bridge = style({ marginBottom: 6, overflowWrap: 'anywhere' })

/** What was said before the open question. A long answer scrolls inside the card. */
export const before = style({
  display: 'grid',
  gap: 8,
  maxHeight: 190,
  overflowY: 'auto',
  overscrollBehavior: 'contain',
  borderRadius: 4,
  '@media': { [low]: { maxHeight: 96 } },
})

export const oldQuestion = style({ color: vars.color.soft, overflowWrap: 'anywhere' })

export const said = style({ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' })

export const small = style({ ...text('small'), color: vars.color.soft, overflowWrap: 'anywhere' })

export const ask = style({
  display: 'flex',
  flexDirection: 'column',
  flexGrow: 1,
  gap: 12,
  animation: `${rise} 420ms ease-out`,
})

/** The follow-up question comes on a white slip over the card. */
export const slip = style([
  lying,
  {
    display: 'flex',
    flexDirection: 'column',
    flexGrow: 1,
    gap: 12,
    margin: '4px -14px -12px',
    padding: '18px 20px 22px',
    borderRadius: vars.rounded.slip,
    background: `${vars.color.sheet} border-box`,
    animation: `${arrive} 620ms cubic-bezier(0.2, 0, 0, 1)`,
    '@media': { [phone]: { margin: '4px -10px -10px', padding: '14px 14px 16px' } },
  },
])

export const answer = style({ display: 'flex', flexDirection: 'column', flexGrow: 1, gap: 6 })

export const label = style({ ...text('small'), color: vars.color.soft })

export const field = style({
  ...text('body'),
  width: '100%',
  flexGrow: 1,
  minHeight: 120,
  maxHeight: '40vh',
  // The field grows with its text. A browser that does not know this shows a scroll bar.
  fieldSizing: 'content',
  resize: 'none',
  // The row of buttons lies over the lower edge of the window.
  scrollMarginBottom: 120,
  padding: '10px 12px',
  border: `1px solid ${vars.color.field}`,
  borderRadius: vars.rounded.button,
  background: vars.color.sheet,
  color: vars.color.ink,
  selectors: {
    '&[data-invalid]': { borderColor: vars.color.alert },
    '&:read-only': { background: 'transparent' },
  },
  '@media': {
    // Safari on the iPhone zooms into fields with smaller text.
    [phone]: { fontSize: '1rem' },
    [low]: { minHeight: 84 },
  },
})

export const problem = style({ ...text('small'), color: vars.color.alert })

export const keys = style({
  ...text('small'),
  color: vars.color.soft,
  '@media': { '(pointer: coarse)': { display: 'none' }, [phone]: { display: 'none' } },
})

const show = keyframes({ from: { opacity: 0 } })

/** Most texts come faster than this, and then the line stays hidden. */
export const onTheWay = style({
  ...text('small'),
  color: vars.color.soft,
  animation: `${show} 200ms ${numbers.slowText}s both`,
})

/** The finished questions lie below the card. The button opens them. */
export const done = style([
  lying,
  {
    ...text('small'),
    display: 'flex',
    alignItems: 'end',
    gap: 8,
    width: '97%',
    height: 56,
    marginInline: 'auto',
    marginTop: -12,
    padding: '0 20px 10px',
    borderRadius: vars.rounded.tab,
    textAlign: 'start',
    cursor: 'pointer',
    WebkitTapHighlightColor: 'transparent',
  },
])

export const doneName = style({
  flexGrow: 1,
  minWidth: 0,
  overflow: 'hidden',
  whiteSpace: 'nowrap',
  textOverflow: 'ellipsis',
})

export const earlier = style({ marginTop: 14 })

/** Always visible, also when the card is higher than the window. */
export const foot = style({
  position: 'sticky',
  bottom: 0,
  background: vars.color['page-bottom'],
  padding: '12px 0 24px',
  '@media': { [phone]: { padding: '10px 0 16px' }, [low]: { padding: '8px 0 12px' } },
})

export const footRow = style({
  ...column,
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: '8px 7px',
})

export const state = style({
  flex: '1 1 14rem',
  fontWeight: 500,
  '@media': { [phone]: { flexBasis: '100%' } },
})

export const veil = style({
  position: 'fixed',
  inset: 0,
  display: 'grid',
  placeItems: 'center',
  padding: 16,
  background: `color-mix(in oklch, ${vars.color['page-bottom']} 82%, transparent)`,
  zIndex: 1,
})

export const modal = style({ width: 'min(420px, 100%)' })

export const dialog = style([
  lying,
  {
    display: 'grid',
    gap: 14,
    padding: '20px 22px 22px',
    borderRadius: vars.rounded.sheet,
    background: `${vars.color.sheet} border-box`,
    outline: 'none',
  },
])

// The transcript

export const part = style([
  lying,
  {
    padding: '0 6px 6px',
    borderRadius: vars.rounded['skill-card'],
    selectors: { '& + &': { marginTop: 9 } },
  },
])

export const partHead = style({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 16,
  minHeight: 54,
  paddingInline: 16,
})

export const partSheet = style({
  display: 'grid',
  gap: 18,
  padding: '18px 16px 20px',
  borderRadius: vars.rounded.sheet,
  background: vars.color.sheet,
})

export const transcript = style({ marginTop: 14, marginBottom: 20 })

export const pairOfTexts = style({ display: 'grid', gap: 6 })

export const strong = style({ fontWeight: 500, overflowWrap: 'anywhere' })
