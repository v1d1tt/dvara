import { render } from '@testing-library/react'
import { expect, test } from 'vitest'
import { Statement } from './Statement'

test('a problem has paragraphs and one list for lines that follow each other', () => {
  const text = 'One.\n\nTwo, with rules:\n- a\n- b\n- c\n\nLast, 3 - 2.\n'
  const { container } = render(<Statement text={text} />)
  const found = [...container.children].map((one) => [one.tagName, one.children.length])
  expect(found).toEqual([
    ['P', 0],
    ['P', 0],
    ['UL', 3],
    ['P', 0],
  ])
  expect(container.querySelectorAll('li')[2]?.textContent).toBe('c')
})
