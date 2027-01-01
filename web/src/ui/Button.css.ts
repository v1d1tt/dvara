import { style, styleVariants } from '@vanilla-extract/css'
import { text } from './text'
import { vars } from './theme.css'

const base = style({
  ...text('body'),
  minHeight: 44,
  border: '1px solid transparent',
  borderRadius: vars.rounded.button,
  color: vars.color.ink,
  cursor: 'pointer',
  WebkitTapHighlightColor: 'transparent',
  transition: 'scale 150ms ease-out, background-color 150ms ease-out',
  selectors: {
    '&[data-pressed]': { scale: 0.97 },
    '&[data-pending]': { cursor: 'progress' },
    '&[data-disabled]': { color: vars.color.soft, cursor: 'default' },
  },
})

/** A link that looks like a button. */
export const asLink = style({
  display: 'inline-flex',
  alignItems: 'center',
  textDecoration: 'none',
})

export const button = styleVariants({
  main: [
    base,
    {
      padding: '0 20px',
      fontWeight: 500,
      color: vars.color['on-main'],
      background: vars.color.main,
      selectors: { '&[data-hovered]': { background: vars.color['main-hover'] } },
    },
  ],
  light: [
    base,
    {
      padding: '0 14px',
      background: vars.color.lightButton,
      boxShadow: vars.shadow.ring,
      selectors: {
        '&[data-hovered]': { background: vars.color.sheet },
        '&[data-disabled]': { background: 'transparent' },
      },
    },
  ],
})
