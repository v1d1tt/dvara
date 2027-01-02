import { style } from '@vanilla-extract/css'
import * as room from '../Room.css'
import { WIDE } from './wide'

const width = 'min(1240px, 100% - 48px)'

export const main = style([
  room.stack,
  {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr)',
    gap: 16,
    alignContent: 'start',
    '@media': {
      [WIDE]: {
        width,
        gridTemplateColumns: 'minmax(280px, min(360px, 36%)) minmax(0, 1fr)',
        alignItems: 'start',
        alignSelf: 'start',
        padding: '8px 0 20px',
      },
    },
  },
])

/** The question stays in view while the person reads a long output. */
export const cards = style({
  minWidth: 0,
  '@media': {
    [WIDE]: {
      position: 'sticky',
      top: 8,
      maxHeight: 'calc(100dvh - 110px)',
      overflowY: 'auto',
      // The shadow of a card needs a place inside a box that scrolls.
      padding: '2px 12px 24px',
      margin: '-2px -12px 0',
    },
  },
})

export const footRow = style([room.footRow, { '@media': { [WIDE]: { width } } }])
