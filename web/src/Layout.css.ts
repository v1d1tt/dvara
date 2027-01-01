import { style } from '@vanilla-extract/css'
import { text } from './ui/text'
import { vars } from './ui/theme.css'

const phone = '(max-width: 620px)'

export const bar = style({
  padding: '10px 28px',
  minHeight: 64,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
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
  flexGrow: 1,
  paddingBottom: 56,
  '@media': { [phone]: { width: 'calc(100% - 32px)' } },
})

/** The links at the end of the page stay at the lower edge, also on a short page. */
export const page = style({ display: 'flex', flexDirection: 'column', minHeight: '100dvh' })

export const nav = style({ display: 'flex', gap: 4, marginRight: -10 })

export const navLink = style({
  display: 'flex',
  alignItems: 'center',
  minHeight: 44,
  paddingInline: 10,
  borderRadius: vars.rounded.button,
  color: vars.color.soft,
  textDecoration: 'none',
  selectors: {
    '&:hover': { color: vars.color.ink },
    '&[aria-current="page"]': { color: vars.color.ink, fontWeight: 500 },
  },
})

export const footer = style({
  display: 'flex',
  gap: 4,
  width: 'min(680px, 100% - 48px)',
  marginInline: 'auto',
  paddingBottom: 20,
  '@media': { [phone]: { width: 'calc(100% - 32px)' } },
})

export const footerLink = style([
  navLink,
  text('small'),
  { selectors: { '&:first-child': { marginLeft: -10 } } },
])
