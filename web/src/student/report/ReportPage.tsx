import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { names, Plain } from '../../room/Around'
import { type Interview, take } from '../../room/calls'
import { Statement } from '../../room/coding/Statement'
import * as room from '../../room/Room.css'
import { accountProblems } from '../../room/Ways'
import { Button } from '../../ui/Button'
import { asLink, button } from '../../ui/Button.css'
import { Loaded, Wrong } from '../../ui/Loaded'
import { PageTitle, Sheet } from '../../ui/Page'
import * as page from '../../ui/Page.css'
import { pairOf } from '../../ui/pairs'
import { Answers } from './Answers'
import { Depth } from './Depth'
import * as css from './Report.css'
import { isShown, nextOf, pointsOf, type Report, reportQuery, summaryOf } from './report'
import { SkillCard } from './SkillCard'

type Props = { interview: Pick<Interview, 'id' | 'mode' | 'opening'> }

/** The report of an interview that is over. */
export function ReportPage({ interview }: Props) {
  const query = useQuery(reportQuery(interview.id))
  return (
    <Plain of={interview}>
      {query.data ? (
        <Body interview={interview} report={query.data} />
      ) : (
        <>
          <PageTitle>Your report</PageTitle>
          <Loaded of={query}>{() => null}</Loaded>
        </>
      )}
    </Plain>
  )
}

function Body({ interview, report }: Props & { report: Report }) {
  const isVisitor = interview.mode === 'trial'
  const skills = report.skills.map(({ skill }) => skill)
  const all = report.skills.flatMap(({ questions }) => questions)
  const points = all.flatMap(pointsOf)
  const shown = points.filter(isShown).length
  return (
    <>
      <PageTitle note={summaryOf(report)}>
        {isVisitor && points.length > 0
          ? `You explained ${shown} of ${points.length} points`
          : names[report.type]}
      </PageTitle>
      <Progress interview={interview.id} report={report} />
      {skills.length > 0 && (
        <>
          <h2 className={css.heading}>Your skills</h2>
          <p className={css.note}>
            An AI model looked for the points in your answers, and it can be wrong. A fixed rule
            made each score from the points.
            {all.some(({ no_score }) => no_score === 'not_asked') &&
              ' ‘0 of 5’ means that the question came and you showed nothing. ‘Not asked’ means that it never came.'}
          </p>
          {report.skills.map((result, place) => (
            <SkillCard
              key={result.skill}
              result={result}
              pair={pairOf(skills, result.skill)}
              isFirst={place === 0}
              isWriting={report.has_writer && report.state === 'finishing'}
            />
          ))}
        </>
      )}
      <div className={css.gap}>
        <Depth turns={report.turns} />
        {isVisitor && <SignInSheet />}
      </div>
      {report.turns.length > 0 && (
        <>
          <h2 className={css.heading}>What was said</h2>
          <p className={css.note}>
            A sentence with a colour and a line shows a point. A dashed line is a false claim.
          </p>
          {report.problem && (
            <Sheet title={`The problem: ${report.problem.title}`}>
              <Statement text={report.problem.statement} />
              <p className={page.small}>
                The tests ran in your browser. Nobody checked the results on another computer.
              </p>
            </Sheet>
          )}
          <div className={room.transcript}>
            <Answers report={report} />
          </div>
        </>
      )}
      {interview.opening ? (
        <Link to="/openings/$opening" params={{ opening: interview.opening }} className={page.link}>
          Back to the opening
        </Link>
      ) : (
        !isVisitor && (
          <Link to="/practise" className={page.link}>
            Go to your interviews
          </Link>
        )
      )}
    </>
  )
}

/** Asks for the words that are missing, and says how far they are. */
function Progress({ interview, report }: { interview: string; report: Report }) {
  const queries = useQueryClient()
  const [wasOpen] = useState(report.state === 'finishing')
  const { mutate, isIdle, isPending, error } = useMutation({
    mutationFn: async (own?: boolean) => {
      const { signal } = new AbortController()
      if (own !== undefined) {
        await take(interview, { do: 'pay', own }, signal)
        return
      }
      const query = reportQuery(interview)
      // After the second try the person decides.
      for (const _ of ['first', 'second']) {
        await take(interview, { do: 'continue' }, signal)
        // A look that is on its way still shows the report from before this try.
        await queries.cancelQueries(query)
        if (nextOf(await queries.fetchQuery({ ...query, staleTime: 0 })) !== 'go') return
      }
    },
    onSettled: () => queries.invalidateQueries(reportQuery(interview)),
  })
  const next = nextOf(report)
  const starts = next === 'go' && isIdle
  useEffect(() => {
    if (starts) mutate(undefined)
  }, [starts, mutate])

  const problem = report.own_account_problem
  const asks = !isPending && (next === 'ask' || (next === 'go' && !isIdle))
  return (
    <>
      {wasOpen && (
        <p role="status" className={css.status}>
          {report.state !== 'finishing'
            ? 'Your report is complete.'
            : !asks &&
              (report.skills.length > 0
                ? 'Your scores and quotes are ready. The explanations are being written.'
                : 'Your report is being made.')}
        </p>
      )}
      {asks && (
        <Sheet>
          <p role="alert">
            {accountProblems[problem]} The explanations could not be written. Your scores and quotes
            are safe.
          </p>
          <Wrong error={error} />
          <div className={page.actions}>
            <Button look="main" onPress={() => mutate(undefined)}>
              Try again
            </Button>
            {report.own_account && (
              <Button look="light" onPress={() => mutate(false)}>
                Use free units
              </Button>
            )}
            {problem && (
              <Link to="/settings" className={page.link}>
                Open the settings
              </Link>
            )}
          </div>
        </Sheet>
      )}
    </>
  )
}

const SignInSheet = () => (
  <Sheet title="Practise a whole interview">
    <p>
      With an account you get 2 free interviews each day, and you choose the topics. The report also
      explains each score. This question and your answers go away within 24 hours.
    </p>
    <div className={page.actions}>
      <Link to="/sign-in" search={{ next: '/practise' }} className={`${button.main} ${asLink}`}>
        Sign in
      </Link>
    </div>
  </Sheet>
)
