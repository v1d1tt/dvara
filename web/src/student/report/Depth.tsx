import { Sheet } from '../../ui/Page'
import * as css from './Report.css'
import type { Report, Spoken } from './report'

const ROW = 34
const levels = ['deep', 'partial', 'surface', ''] as const
const names = { deep: 'Deep', partial: 'Partly', surface: 'Surface', '': 'No answer' }

const nameOf = ({ depth, answered, judged }: Spoken) =>
  answered && !judged ? 'Not read' : names[depth]
const middleOf = ({ depth }: Spoken) => (levels.indexOf(depth) + 0.5) * ROW

function stepOf(turns: Spoken[], place: number): string {
  if (turns[place]?.follow_up === 'harder') return 'Harder question'
  const first = turns.findIndex(({ position }) => position === turns[place]?.position)
  return place === first ? 'First answer' : `Follow-up ${place - first}`
}

/** How deep each answer was, in the order of the interview. */
export function Depth({ turns }: Pick<Report, 'turns'>) {
  if (!turns.some(({ depth }) => depth)) return null
  const share = 100 / turns.length
  const x = (place: number) => `${(place + 0.5) * share}%`
  const positions = [...new Set(turns.map(({ position }) => position))]
  const bottom = levels.length * ROW
  return (
    <Sheet title="How deep your answers were">
      <p>
        Each dot is one answer. It counts all that you had said about the question until then. Only
        a harder question starts again.
      </p>
      <div className={css.plot} aria-hidden="true">
        <ul className={css.levels}>
          {levels.map((level) => (
            <li key={level}>{names[level]}</li>
          ))}
        </ul>
        <svg className={css.picture} height={bottom + 24}>
          <title>How deep your answers were</title>
          {positions.map((position, place) => {
            const first = turns.findIndex((turn) => turn.position === position)
            const count = turns.filter((turn) => turn.position === position).length
            return (
              <g key={position}>
                {place % 2 === 0 && (
                  <rect
                    className={css.band}
                    x={`${first * share}%`}
                    width={`${count * share}%`}
                    height={bottom}
                    rx={4}
                  />
                )}
                <text className={css.number} x={`${(first + count / 2) * share}%`} y={bottom + 18}>
                  {position}
                </text>
              </g>
            )
          })}
          {levels.map((level, row) => (
            <line
              key={level}
              className={css.grid}
              x1="0"
              x2="100%"
              y1={(row + 0.5) * ROW}
              y2={(row + 0.5) * ROW}
            />
          ))}
          {turns.map((turn, place) => {
            const next = turns[place + 1]
            if (next?.position !== turn.position) return null
            const ends = { x1: x(place), x2: x(place + 1), y1: middleOf(turn), y2: middleOf(next) }
            return <line key={turn.number} className={css.joint} {...ends} />
          })}
          {turns.map((turn, place) => (
            <g key={turn.number}>
              <title>{`${turn.position}. ${turn.skill}, ${stepOf(turns, place)}: ${nameOf(turn)}`}</title>
              <rect
                className={css.target}
                x={`${place * share}%`}
                width={`${share}%`}
                height={bottom}
              />
              <circle
                className={turn.depth ? css.mark : css.hollow}
                cx={x(place)}
                cy={middleOf(turn)}
                r={turn.depth ? 6 : 4.5}
              />
            </g>
          ))}
        </svg>
      </div>
      <details>
        <summary className={css.open}>Show this as a table</summary>
        <table className={css.table}>
          <thead>
            <tr>
              {['Question', 'Answer', 'Depth'].map((name) => (
                <th key={name} scope="col" className={css.cell}>
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {turns.map((turn, place) => {
              return (
                <tr key={turn.number}>
                  <th scope="row" className={css.cell}>
                    {turn.position}. {turn.skill}
                  </th>
                  <td className={css.cell}>{stepOf(turns, place)}</td>
                  <td className={css.cell}>{nameOf(turn)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </details>
    </Sheet>
  )
}
