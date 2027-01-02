import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { api, dataOf } from '../api/client'
import { Area, Choice } from '../ui/Area'
import { Button } from '../ui/Button'
import { Confirm } from '../ui/Confirm'
import { Field } from '../ui/Field'
import { Wrong } from '../ui/Loaded'
import { Sheet } from '../ui/Page'
import * as page from '../ui/Page.css'
import { pairs } from '../ui/pairs.css'
import { Conflict } from './Conflict'
import {
  countOf,
  draftOf,
  type Gap,
  type Guide,
  type GuideDraft,
  gapTarget,
  gapText,
  guideOf,
  inserted,
  MOST,
  minutesOf,
  moved,
  newQuestion,
  newSkill,
  type QuestionDraft,
  type SkillDraft,
  same,
  skillName,
  warningText,
  without,
} from './guide'
import * as css from './Hiring.css'
import { PUBLIC, QuestionEditor } from './QuestionEditor'
import { cardsQuery, type Opening, openingQuery, savedOf } from './queries'

const colours = Object.values(pairs)

/** What the server has, and the draft as it was then: the lists of the server point into it. */
type Saved = { version: number; guide: Guide; draft: GuideDraft }

const savedFrom = (opening: Opening, before?: GuideDraft): Saved => ({
  version: opening.guide_version,
  guide: opening.guide,
  draft: draftOf(opening.guide, before),
})

type Props = {
  opening: Opening
  /** Tells the page if there is text that is not saved. */
  onDirty: (isDirty: boolean) => void
}

export function GuideEditor({ opening, onDirty }: Props) {
  const queries = useQueryClient()
  const id = opening.id
  const isLocked = opening.locked
  const [saved, setSaved] = useState(() => savedFrom(opening))
  const [draft, setDraft] = useState(saved.draft)
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set())
  const [said, setSaid] = useState('')
  const [focus, setFocus] = useState<{ id: string } | null>(null)
  const [undo, setUndo] = useState<{ words: string; run: () => void } | null>(null)
  const [newest, setNewest] = useState<Opening | null>(null)
  // What was on the page before 'Take theirs' or a new draft, to bring it back.
  const [aside, setAside] = useState<GuideDraft | null>(null)
  const isDirty = !same(guideOf(draft), saved.guide)

  useEffect(() => onDirty(isDirty), [isDirty, onDirty])

  useEffect(() => {
    if (focus) document.getElementById(focus.id)?.focus()
  }, [focus])

  // Without text of our own, a newer guide of somebody else simply shows.
  useEffect(() => {
    if (isDirty || opening.guide_version <= saved.version) return
    const next = savedFrom(opening, draft)
    setSaved(next)
    setDraft(next.draft)
  }, [opening, isDirty, saved.version, draft])

  const did = (words: string, target: string) => {
    setSaid(words)
    setFocus({ id: target })
  }

  const save = useMutation({
    mutationFn: ({ version, guide }: { version: number; guide: Guide }) =>
      savedOf(
        api.PUT('/api/openings/{opening}/guide', {
          params: { path: { opening: id } },
          body: { version, guide },
        }),
      ),
    onMutate: () => setSaid(''),
    onSuccess: ({ opening: answer, isNewer }, sent) => {
      if (isNewer) return setNewest(answer)
      queries.setQueryData(openingQuery(id).queryKey, answer)
      setNewest(null)
      setDraft((now) => {
        const next = savedFrom(answer, now)
        setSaved(next)
        // Text that was typed while the save was on its way stays, and counts as not saved.
        return same(guideOf(now), sent.guide) ? next.draft : now
      })
    },
  })

  const replace = (next: GuideDraft, words: string) => {
    setAside(countOf(draft) > 0 || draft.length > 0 ? draft : null)
    setDraft(next)
    setUndo(null)
    setOpen(new Set())
    setSaid(words)
    // The button that did this may be gone, and the news is here.
    if (next[0]) setFocus({ id: `${next[0].key}-name` })
  }

  const take = () => {
    if (!newest) return
    const next = savedFrom(newest)
    queries.setQueryData(openingQuery(id).queryKey, newest)
    setSaved(next)
    setNewest(null)
    save.reset()
    replace(next.draft, 'This is the guide that they saved.')
  }

  const keep = () => {
    if (!newest) return
    setSaved(savedFrom(newest))
    save.mutate({ version: newest.guide_version, guide: guideOf(draft) })
  }

  const changeSkill = (s: number, next: (old: SkillDraft) => SkillDraft) =>
    setDraft((old) => old.map((skill, i) => (i === s ? next(skill) : skill)))

  const changeQuestion = (s: number, q: number, next: (old: QuestionDraft) => QuestionDraft) =>
    changeSkill(s, (skill) => ({
      ...skill,
      questions: skill.questions.map((one, i) => (i === q ? next(one) : one)),
    }))

  const toggle = (key: string, isOpen = !open.has(key)) =>
    setOpen((old) => {
      const next = new Set(old)
      if (isOpen) next.add(key)
      else next.delete(key)
      return next
    })

  const addSkill = () => {
    const skill = newSkill()
    setDraft((old) => [...old, skill])
    did(`Added skill ${draft.length + 1}.`, `${skill.key}-name`)
  }

  const moveSkill = (s: number, by: -1 | 1) => {
    const skill = draft[s]
    if (!skill) return
    setDraft((old) => moved(old, s, by))
    const to = s + by
    const end = by === -1 ? to === 0 : to === draft.length - 1
    const button = end === (by === -1) ? 'down' : 'up'
    did(
      `${skillName(skill.name, s)} is now skill ${to + 1} of ${draft.length}.`,
      `${skill.key}-${button}`,
    )
  }

  const removeSkill = (s: number) => {
    const skill = draft[s]
    if (!skill) return
    setDraft((old) => without(old, s))
    const words = `Removed ${skillName(skill.name, s)}.`
    setUndo({
      words,
      run: () => {
        setDraft((old) => inserted(old, s, skill))
        did(`${skillName(skill.name, s)} is back.`, `${skill.key}-name`)
      },
    })
    did(words, 'undo')
  }

  const addQuestion = (s: number, question: QuestionDraft) => {
    const skill = draft[s]
    if (!skill) return
    changeSkill(s, (old) => ({ ...old, questions: [...old.questions, question] }))
    toggle(question.key, true)
    did(
      `Added question ${skill.questions.length + 1} to ${skillName(skill.name, s)}.`,
      `${question.key}-text`,
    )
  }

  const moveQuestion = (s: number, q: number, by: -1 | 1) => {
    const skill = draft[s]
    const question = skill?.questions[q]
    if (!skill || !question) return
    changeSkill(s, (old) => ({ ...old, questions: moved(old.questions, q, by) }))
    const to = q + by
    const button = to === 0 ? 'down' : to === skill.questions.length - 1 ? 'up' : null
    did(
      `The question is now question ${to + 1} of ${skill.questions.length}.`,
      `${question.key}-${button ?? (by === -1 ? 'up' : 'down')}`,
    )
  }

  const removeQuestion = (s: number, q: number) => {
    const skill = draft[s]
    const question = skill?.questions[q]
    if (!skill || !question) return
    changeSkill(s, (old) => ({ ...old, questions: without(old.questions, q) }))
    const words = `Removed question ${q + 1} of ${skillName(skill.name, s)}.`
    setUndo({
      words,
      run: () => {
        setDraft((old) =>
          old.map((one) =>
            one.key === skill.key
              ? { ...one, questions: inserted(one.questions, q, question) }
              : one,
          ),
        )
        did('The question is back.', `${question.key}-toggle`)
      },
    })
    did(words, 'undo')
  }

  const goTo = (gap: Gap) => {
    const { open: key, id: target } = gapTarget(gap, saved.draft)
    if (key) toggle(key, true)
    setFocus({ id: target })
  }

  /** To a warned question, or to the name of a warned skill. */
  const show = (s: number, q: number | null) => {
    const skill = saved.draft[s]
    const question = q === null ? undefined : skill?.questions[q]
    if (question) toggle(question.key, true)
    if (skill) setFocus({ id: question ? `${question.key}-toggle` : `${skill.key}-name` })
  }

  const full = countOf(draft) >= MOST.questions
  const minutes = minutesOf(draft)

  return (
    <>
      <Sheet title="Guide">
        <p>The guide holds what the interview asks, and what a good answer explains.</p>
        {isLocked && (
          <p className={page.strong}>
            The guide is locked since the first invite, so that every candidate gets the same. To
            change the questions, copy the opening.
          </p>
        )}
        <p>
          Expected time: {minutes} of {opening.minutes_limit} minutes. {countOf(draft)} of{' '}
          {opening.questions_limit} questions.
          {minutes > opening.minutes_limit && ' That is too long for one interview.'}
        </p>
        {!isLocked && (
          <Checks opening={opening} draft={draft} saved={saved} goTo={goTo} show={show} />
        )}
      </Sheet>

      {!isLocked && (
        <Drafter
          opening={opening}
          hasContent={draft.length > 0}
          use={(guide, words) => replace(draftOf(guide), words)}
        />
      )}

      <div className={css.form}>
        {draft.map((skill, s) => (
          <section
            key={skill.key}
            className={`${css.skill} ${colours[s % colours.length]}`}
            aria-label={skillName(skill.name, s)}
          >
            <div className={css.skillHead}>
              <div className={css.skillName}>
                <Field
                  id={`${skill.key}-name`}
                  label={`Skill ${s + 1}`}
                  value={skill.name}
                  onChange={(name) => changeSkill(s, (old) => ({ ...old, name }))}
                  maxLength={80}
                  isReadOnly={isLocked}
                  autoComplete="off"
                />
              </div>
              {!isLocked && (
                <div className={page.actions}>
                  <Button
                    id={`${skill.key}-up`}
                    look="light"
                    aria-label={`Move skill ${s + 1} up`}
                    isDisabled={s === 0}
                    onPress={() => moveSkill(s, -1)}
                  >
                    Up
                  </Button>
                  <Button
                    id={`${skill.key}-down`}
                    look="light"
                    aria-label={`Move skill ${s + 1} down`}
                    isDisabled={s === draft.length - 1}
                    onPress={() => moveSkill(s, 1)}
                  >
                    Down
                  </Button>
                  <Button
                    look="light"
                    aria-label={`Remove skill ${s + 1}`}
                    onPress={() => removeSkill(s)}
                  >
                    Remove
                  </Button>
                </div>
              )}
            </div>
            <div className={css.skillSheet}>
              <ol className={page.rows}>
                {skill.questions.map((question, q) => (
                  <QuestionEditor
                    key={question.key}
                    question={question}
                    number={q + 1}
                    isFirst={q === 0}
                    isLast={q === skill.questions.length - 1}
                    isOpen={open.has(question.key)}
                    isLocked={isLocked}
                    warning={warningOf(opening, saved.draft, question.key)}
                    tables={opening.score_tables}
                    toggle={() => toggle(question.key)}
                    change={(next) => changeQuestion(s, q, next)}
                    move={(by) => moveQuestion(s, q, by)}
                    remove={() => removeQuestion(s, q)}
                    did={did}
                  />
                ))}
              </ol>
              {skill.questions.length === 0 && <p className={page.small}>No question yet.</p>}
              {!isLocked && (
                <Adding
                  opening={id}
                  skill={skill}
                  number={s + 1}
                  isFull={full || skill.questions.length >= MOST.ofASkill}
                  add={(question) => addQuestion(s, question)}
                />
              )}
            </div>
          </section>
        ))}
        {!isLocked && draft.length < MOST.skills && (
          <div>
            <Button id="add-skill" look="light" onPress={addSkill}>
              Add a skill
            </Button>
          </div>
        )}
        {!isLocked && (
          <div className={css.bar}>
            {newest && (
              <Conflict
                what="this guide"
                by={newest.guide_saved_by}
                at={newest.guide_saved_at}
                take={take}
                keep={keep}
                isPending={save.isPending}
              >
                <Theirs guide={newest.guide} />
              </Conflict>
            )}
            <div className={page.actions}>
              {!newest && (
                <Button
                  look="main"
                  isPending={save.isPending}
                  onPress={() => save.mutate({ version: saved.version, guide: guideOf(draft) })}
                >
                  Save the guide
                </Button>
              )}
              <span role="status">
                {said} {save.isSuccess && !save.data.isNewer && !isDirty && 'Saved.'}
                {isDirty && 'Not saved yet.'}
              </span>
              {undo && (
                <Button
                  id="undo"
                  look="light"
                  onPress={() => {
                    undo.run()
                    setUndo(null)
                  }}
                >
                  Undo
                </Button>
              )}
              {aside && (
                <Button
                  look="light"
                  onPress={() => {
                    setDraft(aside)
                    setAside(null)
                    setSaid('Your text is back.')
                  }}
                >
                  Bring back my text
                </Button>
              )}
            </div>
            <Wrong error={save.error} />
          </div>
        )}
      </div>
    </>
  )
}

/** The server warns about a saved question. Its key stays while the question moves. */
function warningOf(opening: Opening, saved: GuideDraft, key: string) {
  return opening.warnings.find(
    (one) => one.question !== null && saved[one.skill]?.questions[one.question]?.key === key,
  )?.about
}

type ChecksProps = {
  opening: Opening
  draft: GuideDraft
  saved: Saved
  goTo: (gap: Gap) => void
  show: (skill: number, question: number | null) => void
}

/** What is missing, and what asks about private life. Both are of the last save. */
function Checks({ opening, draft, saved, goTo, show }: ChecksProps) {
  const keys = new Set(
    draft.flatMap((skill) => [skill.key, ...skill.questions.map((one) => one.key)]),
  )
  // A part that is not on the page any more needs no line.
  const isHere = (s: number, q: number | null) => {
    const skill = saved.draft[s]
    const key = q === null ? skill?.key : skill?.questions[q]?.key
    return key !== undefined && keys.has(key)
  }
  const missing = opening.missing.filter((gap) =>
    gap.skill === null
      ? gap.code !== 'no_skill' || draft.length === 0
      : isHere(gap.skill, gap.question),
  )
  const warnings = opening.warnings.filter((one) => isHere(one.skill, one.question))
  const isDirty = !same(guideOf(draft), saved.guide)

  return (
    <>
      {!isDirty && missing.length === 0 ? (
        <p className={page.strong}>Ready: an interview can use this guide.</p>
      ) : (
        <>
          <p className={page.strong}>Not ready yet.</p>
          {isDirty && <p className={page.small}>This list is of the last save.</p>}
          <ul className={css.gaps}>
            {missing.map((gap) => (
              <li key={`${gap.code}-${gap.skill}-${gap.question}`}>
                <button type="button" className={css.gap} onClick={() => goTo(gap)}>
                  {gapText(gap, saved.draft)}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {warnings.length > 0 && (
        <>
          <p className={page.strong}>Check these before you use the guide.</p>
          <ul className={css.gaps}>
            {warnings.map((one) => (
              <li key={`${one.skill}-${one.question}`}>
                <button
                  type="button"
                  className={css.gap}
                  onClick={() => show(one.skill, one.question)}
                >
                  {skillName(saved.draft[one.skill]?.name ?? '', one.skill)}
                  {one.question !== null && `, question ${one.question + 1}`}:{' '}
                  {warningText(one.about)}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  )
}

function Theirs({ guide }: { guide: Guide }) {
  return (
    <details>
      <summary className={css.toggle}>See the questions that they saved</summary>
      <ul className={page.list}>
        {guide.skills.flatMap((skill, s) =>
          skill.questions.map((question, q) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: a list that never changes
            <li key={`${s}-${q}`}>
              {skillName(skill.name, s)}: {question.text || 'no text yet'}
            </li>
          )),
        )}
      </ul>
    </details>
  )
}

type DrafterProps = {
  opening: Opening
  hasContent: boolean
  use: (guide: Guide, words: string) => void
}

function Drafter({ opening, hasContent, use }: DrafterProps) {
  const [wishes, setWishes] = useState('')
  const draft = useMutation({
    mutationFn: () =>
      dataOf(
        api.POST('/api/openings/{opening}/draft', {
          params: { path: { opening: opening.id } },
          body: { wishes },
        }),
      ),
    onSuccess: ({ guide, removed, unfilled }) => {
      const words = [
        'Here is a draft. Read each question, change what you like, then save.',
        removed > 0 && `We threw away ${removed} about private life.`,
        unfilled > 0 && `${unfilled} have no points yet.`,
      ]
      use(guide as Guide, words.filter(Boolean).join(' '))
    },
  })

  return (
    <Sheet title="Draft the guide">
      <p>
        A model reads the saved job description and writes a draft of the guide. It takes about 10
        seconds. Nothing is saved until you save it.
      </p>
      {opening.description ? (
        <>
          <Area
            label="Wishes (you can leave this empty)"
            help="For example: ask more about databases."
            value={wishes}
            onChange={setWishes}
            maxLength={500}
          />
          <div className={page.actions}>
            {hasContent ? (
              <Confirm
                // A new one after each draft, so that the question closes.
                key={draft.data ? draft.submittedAt : 0}
                label="Draft a new guide"
                question="The draft takes the place of the guide on this page. You can bring your text back until you leave the page."
                yes="Replace it with a draft"
                run={() => draft.mutate()}
                isPending={draft.isPending}
                error={null}
              />
            ) : (
              <Button look="light" isPending={draft.isPending} onPress={() => draft.mutate()}>
                Draft the guide
              </Button>
            )}
            <span role="status">
              {draft.isPending && 'Writing the draft.'}
              {draft.isSuccess && 'The draft is below.'}
            </span>
          </div>
          <Wrong error={draft.error} />
        </>
      ) : (
        <p className={page.small}>Write a job description above and save it first.</p>
      )}
    </Sheet>
  )
}

type AddingProps = {
  opening: string
  skill: SkillDraft
  number: number
  isFull: boolean
  add: (question: QuestionDraft) => void
}

function Adding({ opening, skill, number, isFull, add }: AddingProps) {
  const [isChoosing, setChoosing] = useState(false)
  if (isFull) return <p className={page.small}>No room for more questions here.</p>
  return (
    <>
      <div className={page.actions}>
        <Button
          id={`${skill.key}-add`}
          look="light"
          aria-label={`Add a question to skill ${number}`}
          onPress={() => add(newQuestion())}
        >
          Add a question
        </Button>
        <Button
          look="light"
          aria-expanded={isChoosing}
          aria-label={`Add one of our cards to skill ${number}`}
          onPress={() => setChoosing(!isChoosing)}
        >
          Add one of our cards
        </Button>
      </div>
      {isChoosing && (
        <Cards
          opening={opening}
          add={(question) => {
            setChoosing(false)
            add(question)
          }}
        />
      )}
    </>
  )
}

function Cards({ opening, add }: { opening: string; add: (question: QuestionDraft) => void }) {
  const cards = useQuery(cardsQuery(opening))
  const [topic, setTopic] = useState('')
  if (!cards.data) {
    return cards.error ? <Wrong error={cards.error} /> : <p role="status">Loading the cards.</p>
  }
  const fields = [...new Set(cards.data.map((card) => card.field))]
  const chosen = cards.data.find((card) => card.topic === topic) ?? cards.data[0]
  return (
    <div className={page.form}>
      <Choice label="Card" value={chosen?.topic ?? ''} onChange={setTopic}>
        {fields.map((field) => (
          <optgroup key={field} label={field}>
            {cards.data
              .filter((card) => card.field === field)
              .map((card) => (
                <option key={card.topic} value={card.topic}>
                  {card.title} (public)
                </option>
              ))}
          </optgroup>
        ))}
      </Choice>
      {chosen && (
        <>
          <p>{chosen.question.text}</p>
          <p className={page.small}>{PUBLIC}</p>
          <div>
            <Button
              look="light"
              onPress={() => {
                const one = { skills: [{ name: '', questions: [chosen.question] }] }
                const [skill] = draftOf(one)
                const question = skill?.questions[0]
                if (question) add(question)
              }}
            >
              Add this card
            </Button>
          </div>
        </>
      )}
    </div>
  )
}
