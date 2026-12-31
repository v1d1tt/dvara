import { typography } from './tokens'

/** The sizes stand in px in DESIGN.md. In rem a larger text setting of the browser works. */
const rem = (px: string) => `${Number.parseFloat(px) / 16}rem`

/** The style of one text size, for example `...text('title')`. */
export const text = (name: keyof typeof typography) => ({
  ...typography[name],
  fontSize: rem(typography[name].fontSize),
})
