/**
 * The guide while a member changes it. Each part has a key that stays while it moves, so that open
 * questions stay open and the focus can follow. The server never sees the keys.
 */
import type { components } from '../api/schema'

type Schemas = components['schemas']
export type Gap = Required<Schemas['Gap']>
export type Warning = Required<Schemas['Warning']>

// The server sends each field, also one that the page may leave out.
type Point = Required<Schemas['Point']>
type Question = Omit<Required<Schemas['Question']>, 'points' | 'harder' | 'easier'> & {
  points: Point[]
  harder: Required<Schemas['Harder']> | null
  easier: Required<Schemas['Easier']> | null
}
export type Guide = { skills: { name: string; questions: Question[] }[] }
export type Card = Omit<Required<Schemas['Card']>, 'question'> & { question: Question }

export type Keyed = { key: string }
export type PointDraft = Point & Keyed
export type QuestionDraft = Omit<Question, 'points'> & Keyed & { points: PointDraft[] }
export type SkillDraft = Keyed & { name: string; questions: QuestionDraft[] }
export type GuideDraft = SkillDraft[]

export const MOST = { skills: 10, questions: 16, ofASkill: 8, points: 5, harderPoints: 3 }

const newKey = () => crypto.randomUUID()

/** With `before`, each part keeps the key of the part that stood at its place. */
export function draftOf(guide: Guide, before: GuideDraft = []): GuideDraft {
  return guide.skills.map((skill, s) => ({
    key: before[s]?.key ?? newKey(),
    name: skill.name,
    questions: skill.questions.map((question, q) => {
      const old = before[s]?.questions[q]
      return {
        ...question,
        key: old?.key ?? newKey(),
        points: question.points.map((point, p) => ({
          ...point,
          key: old?.points[p]?.key ?? newKey(),
        })),
      }
    }),
  }))
}

export function guideOf(draft: GuideDraft): Guide {
  return {
    skills: draft.map(({ name, questions }) => ({
      name,
      questions: questions.map(({ key: _, points, ...question }) => ({
        ...question,
        points: points.map(({ key: _, ...point }) => point),
      })),
    })),
  }
}

/** The same form, so that two guides can be compared. */
export const same = (a: Guide, b: Guide) =>
  JSON.stringify(guideOf(draftOf(a))) === JSON.stringify(guideOf(draftOf(b)))

export const newQuestion = (): QuestionDraft => ({
  key: newKey(),
  type: 'concepts',
  topic: '',
  text: '',
  reference: '',
  points: [newPoint(), newPoint(), newPoint()],
  harder: null,
  easier: null,
  minutes: 5,
})

export const newPoint = (): PointDraft => ({ key: newKey(), text: '', ask: '', why: false })

export const newSkill = (): SkillDraft => ({ key: newKey(), name: '', questions: [] })

/** One place up (-1) or down (1). The same list when it cannot move. */
export function moved<T>(list: T[], index: number, by: -1 | 1): T[] {
  const to = index + by
  if (to < 0 || to >= list.length) return list
  const next = [...list]
  ;[next[index], next[to]] = [next[to] as T, next[index] as T]
  return next
}

export const inserted = <T>(list: T[], index: number, one: T): T[] => [
  ...list.slice(0, index),
  one,
  ...list.slice(index),
]

export const without = <T>(list: T[], index: number): T[] => list.filter((_, i) => i !== index)

/** A point that goes away takes its number out of the easier question, and the later ones move. */
export function withoutPoint(question: QuestionDraft, index: number): QuestionDraft {
  const gone = index + 1
  const easier = question.easier && {
    ...question.easier,
    points: question.easier.points.filter((n) => n !== gone).map((n) => (n > gone ? n - 1 : n)),
  }
  return { ...question, points: without(question.points, index), easier }
}

export const countOf = (draft: GuideDraft) =>
  draft.reduce((sum, skill) => sum + skill.questions.length, 0)

export const minutesOf = (draft: GuideDraft) =>
  draft.reduce((sum, skill) => sum + skill.questions.reduce((all, q) => all + q.minutes, 0), 0)

export const skillName = (name: string, index: number) => name.trim() || `Skill ${index + 1}`

const gapWords: Record<Gap['code'], string> = {
  no_skill: 'Add a skill with a question.',
  skill_name: 'Write the name of the skill.',
  skill_question: 'Add a question to this skill.',
  question_text: 'Write the question.',
  reference: 'Write what a good answer is.',
  few_points: 'Add points: each question needs 3 to 5.',
  point_text: 'Write each point and its follow-up question.',
  no_why: "Mark at least one point as a 'why' point.",
  harder: 'Finish the harder question: its text, a good answer and 2 or 3 points.',
  easier: 'Finish the easier question: its text and 1 or 2 points that it leads to.',
  many_questions: 'There are more than 8 questions. Remove or move some.',
  long: 'The questions take more than 60 minutes. Make some shorter or remove one.',
}

/** What one line of the list says. */
export function gapText(gap: Gap, draft: GuideDraft): string {
  const words = gapWords[gap.code]
  if (gap.skill === null) return words
  const skill = draft[gap.skill]
  const where = skillName(skill?.name ?? '', gap.skill)
  return gap.question === null
    ? `${where}: ${words}`
    : `${where}, question ${gap.question + 1}: ${words}`
}

const privateWords: Record<Warning['about'], string> = {
  age: 'age',
  family: 'family',
  marriage_or_children: 'marriage or children',
  health_or_disability: 'health or a disability',
  religion_or_caste: 'religion or caste',
  origin: 'origin',
  politics: 'politics',
  gender_or_sexuality: 'gender or sexuality',
}

export const warningText = (about: Warning['about']) =>
  `This asks about ${privateWords[about]}. That is private life: it says nothing about the work, ` +
  'and it can be unfair or against the law.'

/** The element that a line of the list leads to. */
export function gapTarget(gap: Gap, draft: GuideDraft): { open?: string; id: string } {
  if (gap.skill === null) return { id: 'add-skill' }
  const skill = draft[gap.skill]
  if (!skill) return { id: 'add-skill' }
  if (gap.code === 'skill_name') return { id: `${skill.key}-name` }
  if (gap.question === null) return { id: `${skill.key}-add` }
  const question = skill.questions[gap.question]
  if (!question) return { id: `${skill.key}-add` }
  const field: Partial<Record<Gap['code'], string>> = {
    question_text: 'text',
    reference: 'reference',
    few_points: 'add-point',
    harder: 'harder',
    easier: 'easier',
  }
  const firstEmpty = question.points.find((point) => !point.text.trim() || !point.ask.trim())
  const id =
    gap.code === 'point_text' && firstEmpty
      ? `${firstEmpty.key}-${firstEmpty.text.trim() ? 'ask' : 'text'}`
      : gap.code === 'no_why' && question.points[0]
        ? `${question.points[0].key}-text`
        : `${question.key}-${field[gap.code] ?? 'toggle'}`
  return { open: question.key, id }
}
