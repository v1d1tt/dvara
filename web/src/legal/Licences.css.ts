import { styleVariants } from '@vanilla-extract/css'
import { text } from '../ui/text'

export const licence = styleVariants({
  name: { minHeight: 44, paddingBlock: 10, cursor: 'pointer' },
  text: { ...text('small'), whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
})
