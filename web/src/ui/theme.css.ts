import { createGlobalTheme, globalStyle } from '@vanilla-extract/css'
import { text } from './text'
import { colors, lift, lightButton, rounded } from './tokens'

export const vars = createGlobalTheme(':root', {
  color: { ...colors, lightButton },
  rounded,
  shadow: { lift, ring: `0 0 0 1px ${colors.line}` },
})

globalStyle('*, *::before, *::after', { boxSizing: 'border-box', margin: 0 })

globalStyle('html', {
  // The page colour stands on <html>, so that it stays still when the page scrolls.
  background: `linear-gradient(180deg, ${vars.color['page-top']}, ${vars.color['page-bottom']}) fixed`,
  textSizeAdjust: '100%',
  scrollbarColor: `${vars.color.field} transparent`,
})

globalStyle('body', {
  ...text('body'),
  minHeight: '100dvh',
  color: vars.color.ink,
  accentColor: vars.color.main,
  WebkitFontSmoothing: 'antialiased',
})

globalStyle('h1, h2, h3', { textWrap: 'balance' })
globalStyle('p, li, dd', { textWrap: 'pretty' })
globalStyle('::selection', { background: vars.color.pick })
globalStyle(':focus-visible', { outline: `2px solid ${vars.color.main}`, outlineOffset: '3px' })

globalStyle('*, *::before, *::after', {
  '@media': {
    '(prefers-reduced-motion: reduce)': {
      transitionDuration: '1ms !important',
      animationDuration: '1ms !important',
      animationDelay: '0ms !important',
    },
  },
})
