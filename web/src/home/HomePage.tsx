import { useMutation, useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { useSignIn } from '../account/session'
import { api, dataOf } from '../api/client'
import { budgetQuery } from '../limits/budget'
import { Button } from '../ui/Button'
import { asLink, button } from '../ui/Button.css'
import { timeOf } from '../ui/clock'
import { Wrong } from '../ui/Loaded'
import { Sheet } from '../ui/Page'
import * as page from '../ui/Page.css'
import * as css from './HomePage.css'

export function HomePage() {
  const isPerson = useSignIn().data?.who === 'person'
  return (
    <>
      <div className={css.intro}>
        <h1 className={css.title}>An interviewer that shows the words behind each score</h1>
        <p className={css.lead}>
          Dvara asks a question, listens, and asks again about what you said. At the end, each score
          stands next to the exact sentences that it comes from. It is for students who practise and
          for small teams that hire.
        </p>
      </div>
      {isPerson ? <Practise /> : <TryOne />}
      <div className={css.below}>
        <Sheet title="Where the work stands">
          <p>
            You can practise now: an interview about concepts, with spoken or typed answers and
            follow-up questions, and a report with a score and your own words for each skill.
            Interviews with coding do not exist yet.
          </p>
          <p>
            <Link to="/status" className={page.link}>
              See what works right now
            </Link>
          </p>
        </Sheet>
      </div>
    </>
  )
}

/** One question for a visitor. The same room, without an account. */
function TryOne() {
  const navigate = useNavigate()
  // It also wakes the sleeping database, so the question comes faster after the press.
  const budget = useQuery(budgetQuery)
  const begin = useMutation({
    mutationFn: () => dataOf(api.POST('/api/trial', { body: { type: 'concepts' } })),
    onSuccess: ({ id }) => navigate({ to: '/interviews/$interview', params: { interview: id } }),
  })
  const emptyUntil = budget.data?.visitors === false && budget.data.new_at
  return (
    <section className={css.card} aria-labelledby="try">
      <h2 id="try" className={css.cardName}>
        Try one question
      </h2>
      <p className={css.sentence}>
        Answer one question about a computer science concept. The interviewer asks again about what
        you wrote. Then you see which points you explained, each with your own sentence.
      </p>
      <p className={css.facts}>
        You type, and it takes at most 6 minutes. An AI model at Cloudflare reads your answers, so
        write nothing private. We delete them within 24 hours.{' '}
        <Link to="/privacy" className={page.link}>
          Privacy
        </Link>
      </p>
      {emptyUntil && (
        <p role="status" className={css.note}>
          The free questions for visitors are used up for today. New ones at {timeOf(emptyUntil)}.
        </p>
      )}
      <div className={css.actions}>
        {!emptyUntil && (
          <Button look="main" isPending={begin.isPending} onPress={() => begin.mutate()}>
            {begin.isPending ? 'Choosing a question' : 'Ask me a question'}
          </Button>
        )}
        <Link to="/practise" className={page.link}>
          {emptyUntil ? 'Sign in for a whole interview' : 'Or sign in for a whole interview'}
        </Link>
      </div>
      <Wrong error={begin.error} />
    </section>
  )
}

function Practise() {
  return (
    <section className={css.card} aria-labelledby="practise">
      <h2 id="practise" className={css.cardName}>
        Practise
      </h2>
      <p className={css.sentence}>
        Choose your topics, answer the questions, and read again what you said.
      </p>
      <div className={css.actions}>
        <Link to="/practise" className={`${button.main} ${asLink}`}>
          Practise an interview
        </Link>
      </div>
    </section>
  )
}
