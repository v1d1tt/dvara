import * as room from '../../room/Room.css'
import { pairOf } from '../../ui/pairs'
import { CodeOfAnswer } from './CodeOfAnswer'
import { usePlace } from './QuoteLink'
import * as css from './Report.css'
import { placeOf, type Report, type Spoken } from './report'

/** The places that the report quotes. */
function marksOf({ skills }: Report) {
  const proofs = new Set<string>()
  const falseClaims = new Set<string>()
  for (const { points, harder, false_claim } of skills.flatMap(({ questions }) => questions)) {
    for (const { quote } of [...points, ...(harder?.points ?? [])]) {
      if (quote) proofs.add(placeOf(quote.turn, quote.sentence))
    }
    if (false_claim) falseClaims.add(placeOf(false_claim.turn, false_claim.sentence))
  }
  return { proofs, falseClaims }
}

/** Every question and every answer, with a mark on each sentence that the report quotes. */
export function Answers({ report }: { report: Report }) {
  const place = usePlace()
  const marks = marksOf(report)
  const skills = report.skills.map(({ skill }) => skill)
  const positions = [...new Set(report.turns.map(({ position }) => position))]
  const count = report.skills.flatMap(({ questions }) => questions).length
  return positions.map((position) => {
    const turns = report.turns.filter((turn) => turn.position === position)
    const skill = turns[0]?.skill ?? ''
    return (
      <section key={position} className={`${room.part} ${pairOf(skills, skill)}`}>
        <div className={room.partHead}>
          <h3 className={room.skill}>{skill}</h3>
          <span className={room.place}>
            Question {position} of {count}
          </span>
        </div>
        <ol className={`${room.partSheet} ${room.tabs}`}>
          {turns.map((turn) => (
            <li key={turn.number} className={room.pairOfTexts}>
              <p className={room.strong}>
                {turn.bridge} {turn.question}
              </p>
              {turn.hint && <p className={css.small}>Hint: {turn.hint}</p>}
              <Said turn={turn} place={place} {...marks} />
              {turn.code && <CodeOfAnswer turn={turn.number} code={turn.code} place={place} />}
            </li>
          ))}
        </ol>
      </section>
    )
  })
}

type SaidProps = { turn: Spoken; place: string } & ReturnType<typeof marksOf>

function Said({ turn, place, proofs, falseClaims }: SaidProps) {
  if (turn.skipped) return <p className={css.small}>You skipped this question.</p>
  if (!turn.answered) return <p className={css.small}>You did not answer this question.</p>
  const whole = placeOf(turn.number, null)
  return (
    <>
      <p id={whole} tabIndex={-1} className={`${room.said} ${place === whole ? css.here : ''}`}>
        {turn.answer.map(({ sentence, text }, part) => {
          const id = placeOf(turn.number, sentence)
          const isProof = proofs.has(id)
          const isFalse = falseClaims.has(id)
          if (sentence === null || !(isProof || isFalse)) return text
          const looks = [isProof ? css.proof : css.falseClaim, place === id ? css.here : '']
          return (
            // biome-ignore lint/suspicious/noArrayIndexKey: the parts of a saved answer never move
            <mark key={part} id={id} tabIndex={-1} className={looks.join(' ')}>
              {text}
              <span className={css.spoken}>
                {isProof && ' (shows a point)'}
                {isFalse && ' (false claim)'}
              </span>
            </mark>
          )
        })}
      </p>
      {falseClaims.has(whole) && (
        <p className={css.small}>There is a false claim in this answer.</p>
      )}
    </>
  )
}
