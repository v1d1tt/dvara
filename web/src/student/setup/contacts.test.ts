import { expect, test } from 'vitest'
import { contactsIn, withoutContacts } from './contacts'

const CV = `Asha Rao
+91 98765 43210 | asha.rao@example.com | github.com/asha
Flat 12, Lake Road, Pune, 411001
Education
B.Tech 2021 - 2025, CGPA 8.9
Projects
Notes app (2023-2024): search over 12000 notes, 3 times faster
Flood map: reads 400 000 points, 2024 01 02`

test('finds the phone, the email address and the address', () => {
  expect(contactsIn(CV)).toEqual([
    'asha.rao@example.com',
    '+91 98765 43210',
    'Flat 12, Lake Road, Pune, 411001',
  ])
})

test('takes only these out', () => {
  const left = withoutContacts(CV)
  expect(contactsIn(left)).toEqual([])
  expect(left).toContain('Notes app (2023-2024): search over 12000 notes, 3 times faster')
  expect(left).toContain('B.Tech 2021 - 2025, CGPA 8.9')
  expect(left).toContain('github.com/asha')
  expect(left).not.toMatch(/98765|Lake Road|example\.com/)
})

test.each([
  ['(020) 2567 8901'],
  ['9876543210'],
  ['+1 (415) 555-0100'],
  ['a.b+c@mail.example.co.in'],
])('finds %s', (contact) => {
  expect(contactsIn(`Call me: ${contact}.`)).toEqual([contact])
})

test.each([['2019 2020 2021 2022'], ['Served 1200000 calls'], ['from 2021 - 2023'], ['v2.10.3']])(
  'leaves %s',
  (text) => {
    expect(contactsIn(text)).toEqual([])
  },
)

test('an address label counts on each line, a place with a number only at the top', () => {
  const work = Array.from({ length: 12 }, (_, n) => `Work ${n}`).join('\n')
  expect(contactsIn(`${work}\nAddress: 4 Hill Lane`)).toEqual(['Address: 4 Hill Lane'])
  expect(contactsIn(`${work}\nMapped 5 floods, sector by sector`)).toEqual([])
})
