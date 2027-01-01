import { pairOf } from '../ui/pairs'
import type { Interview, Turn } from './calls'
import * as css from './Room.css'

/** The questions and answers, each follow-up under its main question. */
export function Transcript({ interview, turns }: { interview: Interview; turns: Turn[] }) {
  const { skills } = interview
  const positions = [...new Set(turns.map(({ position }) => position))]
  return positions.map((position) => {
    const own = turns.filter((turn) => turn.position === position)
    const skill = skills[position - 1] ?? ''
    return (
      <section key={position} className={`${css.part} ${pairOf(skills, skill)}`}>
        <div className={css.partHead}>
          <h2 className={css.skill}>{skill}</h2>
          <span className={css.place}>
            Question {position} of {skills.length}
          </span>
        </div>
        <ol className={`${css.partSheet} ${css.tabs}`}>
          {own.map((turn) => (
            <li key={turn.number} className={css.pairOfTexts}>
              <p className={css.strong}>
                {turn.bridge} {turn.question}
              </p>
              {turn.hint && <p className={css.small}>Hint: {turn.hint}</p>}
              <Said turn={turn} />
            </li>
          ))}
        </ol>
      </section>
    )
  })
}

export function Said({ turn }: { turn: Turn }) {
  if (turn.skipped) return <p className={css.small}>You skipped this question.</p>
  if (!turn.answered) return <p className={css.small}>You did not answer this question.</p>
  return <p className={css.said}>{turn.answer}</p>
}
