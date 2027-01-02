import { Area, Choice } from '../ui/Area'
import { Button } from '../ui/Button'
import { Check } from '../ui/Field'
import * as page from '../ui/Page.css'
import {
  MOST,
  newPoint,
  type PointDraft,
  type QuestionDraft,
  type Warning,
  warningText,
  without,
  withoutPoint,
} from './guide'
import * as css from './Hiring.css'
import type { Opening } from './queries'

export const PUBLIC = 'Public: a candidate can read this question and its answer.'

const types = { concepts: 'Concepts', cv: 'CV and project', behavioural: 'Behavioural' }

type Props = {
  question: QuestionDraft
  number: number
  isFirst: boolean
  isLast: boolean
  isOpen: boolean
  isLocked: boolean
  warning: Warning['about'] | undefined
  tables: Opening['score_tables']
  toggle: () => void
  change: (next: (old: QuestionDraft) => QuestionDraft) => void
  move: (by: -1 | 1) => void
  remove: () => void
  /** Says what happened, and moves the focus. */
  did: (words: string, focus: string) => void
}

export function QuestionEditor({ question, number, isOpen, isLocked, change, ...props }: Props) {
  const { key } = question
  const set = (values: Partial<QuestionDraft>) => change((old) => ({ ...old, ...values }))
  const name = `Question ${number}`

  return (
    <li className={css.question}>
      <h3>
        <button
          type="button"
          id={`${key}-toggle`}
          className={css.toggle}
          aria-expanded={isOpen}
          onClick={props.toggle}
        >
          <span>
            {name}: {question.text.trim() || 'no text yet'}
          </span>
          <span className={`${page.small} ${css.facts}`}>
            {question.topic && 'Public card, '}
            {question.minutes} min{props.warning && ', private life'}
          </span>
        </button>
      </h3>
      {isOpen && (
        <div className={css.body}>
          {props.warning && <p className={page.problem}>{warningText(props.warning)}</p>}
          {question.topic && <p className={page.small}>{PUBLIC}</p>}
          <Area
            id={`${key}-text`}
            label="The question"
            value={question.text}
            onChange={(text) => set({ text })}
            maxLength={600}
            isReadOnly={isLocked}
          />
          <div className={page.actions}>
            <Choice
              label="Kind of question"
              value={question.type}
              onChange={(type) => set({ type: type as QuestionDraft['type'] })}
              disabled={isLocked}
            >
              {Object.entries(types).map(([value, words]) => (
                <option key={value} value={value}>
                  {words}
                </option>
              ))}
            </Choice>
            <Choice
              label="Minutes"
              value={String(question.minutes)}
              onChange={(minutes) => set({ minutes: Number(minutes) })}
              disabled={isLocked}
            >
              {Array.from({ length: 30 }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </Choice>
          </div>
          <Area
            id={`${key}-reference`}
            label="A good answer"
            help="The candidate does not see it."
            value={question.reference}
            onChange={(reference) => set({ reference })}
            maxLength={3000}
            rows={3}
            isReadOnly={isLocked}
          />
          <Points question={question} isLocked={isLocked} change={change} did={props.did} />
          <Harder question={question} isLocked={isLocked} change={change} did={props.did} />
          <Easier question={question} isLocked={isLocked} change={change} did={props.did} />
          <Scores points={question.points.length} tables={props.tables} />
          {!isLocked && (
            <div className={page.actions}>
              <Button
                id={`${key}-up`}
                look="light"
                aria-label={`Move question ${number} up`}
                isDisabled={props.isFirst}
                onPress={() => props.move(-1)}
              >
                Move up
              </Button>
              <Button
                id={`${key}-down`}
                look="light"
                aria-label={`Move question ${number} down`}
                isDisabled={props.isLast}
                onPress={() => props.move(1)}
              >
                Move down
              </Button>
              <Button look="light" aria-label={`Remove question ${number}`} onPress={props.remove}>
                Remove question
              </Button>
            </div>
          )}
        </div>
      )}
    </li>
  )
}

type PartProps = Pick<Props, 'question' | 'isLocked' | 'change' | 'did'>

function Points({ question, isLocked, change, did }: PartProps) {
  const set = (index: number, values: Partial<PointDraft>) =>
    change((old) => ({
      ...old,
      points: old.points.map((point, i) => (i === index ? { ...point, ...values } : point)),
    }))
  return (
    <fieldset className={css.group}>
      <legend className={css.groupName}>Points: what a good answer explains</legend>
      {question.points.map((point, i) => (
        <div key={point.key} className={page.form}>
          <Area
            id={`${point.key}-text`}
            label={`Point ${i + 1}`}
            value={point.text}
            onChange={(text) => set(i, { text })}
            maxLength={300}
            rows={1}
            isReadOnly={isLocked}
          />
          <Area
            id={`${point.key}-ask`}
            label={`Follow-up question for point ${i + 1}`}
            help="Asked when an answer misses this point. It should not give the point away."
            value={point.ask}
            onChange={(ask) => set(i, { ask })}
            maxLength={300}
            rows={1}
            isReadOnly={isLocked}
          />
          <div className={page.actions}>
            <Check isSelected={point.why} onChange={(why) => !isLocked && set(i, { why })}>
              Why point: a reason, a cost, a risk or a limit
            </Check>
            {!isLocked && (
              <Button
                look="light"
                aria-label={`Remove point ${i + 1}`}
                onPress={() => {
                  change((old) => withoutPoint(old, i))
                  did(`Removed point ${i + 1}.`, `${question.key}-add-point`)
                }}
              >
                Remove point
              </Button>
            )}
          </div>
        </div>
      ))}
      {!isLocked && question.points.length < MOST.points && (
        <div>
          <Button
            id={`${question.key}-add-point`}
            look="light"
            onPress={() => {
              const point = newPoint()
              change((old) => ({ ...old, points: [...old.points, point] }))
              did(`Added point ${question.points.length + 1}.`, `${point.key}-text`)
            }}
          >
            Add a point
          </Button>
        </div>
      )}
    </fieldset>
  )
}

function Harder({ question, isLocked, change, did }: PartProps) {
  const { key, harder } = question
  const set = (values: Partial<NonNullable<QuestionDraft['harder']>>) =>
    change((old) => (old.harder ? { ...old, harder: { ...old.harder, ...values } } : old))
  return (
    <fieldset className={css.group}>
      <legend className={css.groupName}>Harder question, after a very good answer</legend>
      {harder ? (
        <>
          <Area
            id={`${key}-harder`}
            label="The harder question"
            value={harder.question}
            onChange={(value) => set({ question: value })}
            maxLength={600}
            isReadOnly={isLocked}
          />
          <Area
            label="A good answer to it"
            value={harder.reference}
            onChange={(reference) => set({ reference })}
            maxLength={2000}
            isReadOnly={isLocked}
          />
          {harder.points.map((point, i) => (
            <Area
              // biome-ignore lint/suspicious/noArrayIndexKey: these lines have no order of their own
              key={i}
              id={`${key}-harder-${i}`}
              label={`Point ${i + 1} of the harder answer`}
              value={point}
              onChange={(value) =>
                set({ points: harder.points.map((old, at) => (at === i ? value : old)) })
              }
              maxLength={300}
              rows={1}
              isReadOnly={isLocked}
            />
          ))}
          {!isLocked && (
            <div className={page.actions}>
              {harder.points.length < MOST.harderPoints ? (
                <Button
                  look="light"
                  onPress={() => {
                    set({ points: [...harder.points, ''] })
                    did('Added a point.', `${key}-harder-${harder.points.length}`)
                  }}
                >
                  Add a point to the harder answer
                </Button>
              ) : (
                <Button
                  look="light"
                  onPress={() => {
                    set({ points: without(harder.points, harder.points.length - 1) })
                    did('Removed the last point.', `${key}-harder`)
                  }}
                >
                  Remove the last point
                </Button>
              )}
              <Button
                look="light"
                onPress={() => {
                  change((old) => ({ ...old, harder: null }))
                  did('Removed the harder question.', `${key}-add-harder`)
                }}
              >
                Remove the harder question
              </Button>
            </div>
          )}
        </>
      ) : (
        <div>
          {isLocked ? (
            <p className={page.small}>None.</p>
          ) : (
            <Button
              id={`${key}-add-harder`}
              look="light"
              onPress={() => {
                change((old) => ({
                  ...old,
                  harder: { question: '', reference: '', points: ['', ''] },
                }))
                did('Added a harder question.', `${key}-harder`)
              }}
            >
              Add a harder question
            </Button>
          )}
        </div>
      )}
    </fieldset>
  )
}

function Easier({ question, isLocked, change, did }: PartProps) {
  const { key, easier } = question
  const set = (values: Partial<NonNullable<QuestionDraft['easier']>>) =>
    change((old) => (old.easier ? { ...old, easier: { ...old.easier, ...values } } : old))
  return (
    <fieldset className={css.group}>
      <legend className={css.groupName}>Easier question, after a weak answer</legend>
      {easier ? (
        <>
          <Area
            id={`${key}-easier`}
            label="The easier question"
            value={easier.question}
            onChange={(value) => set({ question: value })}
            maxLength={600}
            isReadOnly={isLocked}
          />
          <fieldset className={page.choices}>
            <legend className={page.small}>It leads to these points, at most 2:</legend>
            {question.points.map((point, i) => (
              <Check
                key={point.key}
                isSelected={easier.points.includes(i + 1)}
                onChange={(isOn) => {
                  const others = easier.points.filter((n) => n !== i + 1)
                  const points = isOn ? [...others, i + 1].sort().slice(0, 2) : others
                  if (!isLocked) set({ points })
                }}
              >
                Point {i + 1}
              </Check>
            ))}
          </fieldset>
          {!isLocked && (
            <div>
              <Button
                look="light"
                onPress={() => {
                  change((old) => ({ ...old, easier: null }))
                  did('Removed the easier question.', `${key}-add-easier`)
                }}
              >
                Remove the easier question
              </Button>
            </div>
          )}
        </>
      ) : (
        <div>
          {isLocked ? (
            <p className={page.small}>None.</p>
          ) : (
            <Button
              id={`${key}-add-easier`}
              look="light"
              onPress={() => {
                change((old) => ({ ...old, easier: { question: '', points: [] } }))
                did('Added an easier question.', `${key}-easier`)
              }}
            >
              Add an easier question
            </Button>
          )}
        </div>
      )}
    </fieldset>
  )
}

/** What a score means for this question. The words come from the server. */
function Scores({ points, tables }: { points: number; tables: Opening['score_tables'] }) {
  const table = tables.find((one) => one.points === points)
  if (!table) {
    return <p className={page.small}>With 3 to 5 points, you see here what each score means.</p>
  }
  return (
    <details>
      <summary className={css.toggle}>What a score from 0 to 5 means here</summary>
      <table className={css.table}>
        <tbody>
          {table.rows.map((words, score) => (
            <tr key={words}>
              <th scope="row" className={css.score}>
                {score} of 5
              </th>
              <td className={css.cell}>{words}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  )
}
