import { styleVariants } from '@vanilla-extract/css'
import { vars } from './theme.css'

const { color } = vars
const pair = (a: string, b: string) => ({
  background: `linear-gradient(115deg, ${a}, ${b}) border-box`,
})

/** The two colours of a card, in the order of DESIGN.md. */
export const pairs = styleVariants({
  sky: pair(color['sky-a'], color['sky-b']),
  apricot: pair(color['apricot-a'], color['apricot-b']),
  meadow: pair(color['meadow-a'], color['meadow-b']),
  blossom: pair(color['blossom-a'], color['blossom-b']),
  straw: pair(color['straw-a'], color['straw-b']),
})
