import { createVar, styleVariants } from '@vanilla-extract/css'
import { vars } from './theme.css'

const { color } = vars
/** The colour of the wash on a card. */
export const deep = createVar()

const pair = (a: string, b: string, wash: string) => ({
  vars: { [deep]: wash },
  background: `linear-gradient(115deg, ${a}, ${b}) border-box`,
})

/** The two colours of a card, in the order of DESIGN.md. */
export const pairs = styleVariants({
  sky: pair(color['sky-a'], color['sky-b'], color['sky-deep']),
  apricot: pair(color['apricot-a'], color['apricot-b'], color['apricot-deep']),
  meadow: pair(color['meadow-a'], color['meadow-b'], color['meadow-deep']),
  blossom: pair(color['blossom-a'], color['blossom-b'], color['blossom-deep']),
  straw: pair(color['straw-a'], color['straw-b'], color['straw-deep']),
})
