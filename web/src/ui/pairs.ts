import { pairs } from './pairs.css'

const order = Object.values(pairs)

/** The pair of a skill: the first skill of an interview is sky, the sixth is sky again. */
export const pairOf = (skills: string[], skill: string): string =>
  order[Math.max(0, [...new Set(skills)].indexOf(skill)) % order.length] ?? ''
