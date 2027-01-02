import { Link } from '@tanstack/react-router'
import { PageTitle, Sheet } from '../ui/Page'
import * as css from '../ui/Page.css'

export function TermsPage() {
  return (
    <>
      <PageTitle note="The rules for using Dvara, in plain words. Last change: 2 January 2027.">
        Terms
      </PageTitle>
      <Sheet title="What Dvara is">
        <p>
          Dvara is a free student project of one person. It is an AI interviewer for students who
          practise and for small teams that hire. It is still being built, so some parts are
          missing.
        </p>
      </Sheet>
      <Sheet title="Who can use it">
        <ul className={css.list}>
          <li>You are 18 or older.</li>
          <li>
            You sign in with your own GitHub or Google account. A candidate needs no account, only
            the link from a team.
          </li>
        </ul>
      </Sheet>
      <Sheet title="What we ask of you">
        <ul className={css.list}>
          <li>Invite only people who know you and expect the link.</li>
          <li>Do not try to see the data of others, and do not overload the site on purpose.</li>
          <li>Do not write anything that is against the law or that hurts other people.</li>
        </ul>
        <p>We can close an account that breaks these rules.</p>
      </Sheet>
      <Sheet title="If your team interviews candidates">
        <ul className={css.list}>
          <li>People in your team decide about a candidate. Never let a score decide alone.</li>
          <li>A no to the interview, or extra time, must not count against a candidate.</li>
          <li>Use what a candidate says only for this job.</li>
        </ul>
      </Sheet>
      <Sheet title="What you can expect">
        <ul className={css.list}>
          <li>
            The site can be slow, have mistakes or stop for some time. We give no promise that it
            always works, so keep your own copy of anything important.
          </li>
          <li>If Dvara ends for good, we say so on the first page and then delete all data.</li>
          <li>What you write stays yours. We use it only to run Dvara for you.</li>
        </ul>
      </Sheet>
      <Sheet title="Your data">
        <p>
          The{' '}
          <Link to="/privacy" className={css.link}>
            privacy page
          </Link>{' '}
          says what we save. You can delete your account in the settings at any time. A candidate
          can delete the interview with the same link.
        </p>
      </Sheet>
      <Sheet title="Changes and questions">
        <p>
          If these rules change, the date at the top changes too. For questions, write to the person
          who builds Dvara on{' '}
          <a href="https://github.com/v1d1tt" className={css.link}>
            GitHub
          </a>
          .
        </p>
      </Sheet>
    </>
  )
}
