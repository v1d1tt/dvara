import { PageTitle, Sheet } from '../ui/Page'
import * as css from '../ui/Page.css'

/** The facts of this page come from docs/PRD.md, section 11. A change there needs a change here. */
export function PrivacyPage() {
  return (
    <>
      <PageTitle note="What Dvara saves about you today, where it is, and when it goes away. Last change: 1 January 2027.">
        Privacy
      </PageTitle>
      <Sheet title="The short form">
        <ul className={css.list}>
          <li>
            We save your name, your email address and your teams. We show no ads and sell nothing.
          </li>
          <li>We do not track you. There is no analytics tool on this site.</li>
          <li>You can delete your account in the settings, at any time and without asking.</li>
        </ul>
      </Sheet>
      <Sheet title="What we save">
        <ul className={css.list}>
          <li>
            <strong>Your account:</strong> name, email address, time zone, and the day on which you
            said that you are 18 or older.
          </li>
          <li>
            <strong>Your ways to sign in:</strong> the number of your GitHub or Google account, and
            its name or email address. We never get your password. We throw away the key that GitHub
            or Google gives us, and we do not read your repos, contacts or files.
          </li>
          <li>
            <strong>Your sign-ins:</strong> a random number for each browser. It ends after 14 days
            or when you sign out.
          </li>
          <li>
            <strong>Your teams:</strong> names, contact lines, who is a member, and invite links. We
            save only a fingerprint of a link, and we delete it 30 days after the link ended.
          </li>
        </ul>
      </Sheet>
      <Sheet title="Who sees it">
        <ul className={css.list}>
          <li>The members of a team see the name and the email address of each other.</li>
          <li>If you open an invite link, you see the name of the team and of its owner.</li>
          <li>
            The person who runs Dvara can read the database, to repair it. No other person can.
          </li>
        </ul>
      </Sheet>
      <Sheet title="Where it is">
        <ul className={css.list}>
          <li>
            The server runs at Vercel and the database at Neon. Both companies work for us here, and
            both machines are in Singapore.
          </li>
          <li>
            Vercel sees your IP address, as every host does, and keeps it in its own logs for a
            short time. We do not save it in our database.
          </li>
          <li>GitHub or Google know that you signed in to Dvara.</li>
        </ul>
      </Sheet>
      <Sheet title="Cookies">
        <p>
          We use two cookies, and the site does not work without them. One keeps you signed in. The
          other one stops a foreign site from sending orders in your name. The page also keeps an
          opened invite link in the tab until you join or close the tab.
        </p>
      </Sheet>
      <Sheet title="When you delete something">
        <p>
          If you delete your account, we delete all rows with your data at once. If you own a team,
          you first choose a new owner or delete the team.
        </p>
        <p>
          Two kinds of technical copies can hold it a little longer. The database can go back up to
          6 hours, so that we can repair a mistake. And when we test a new version of Dvara, it
          works on a copy of the database. We delete that copy when the test is over, in most cases
          after a few days.
        </p>
      </Sheet>
      <Sheet title="Interviews">
        <p>
          You cannot do an interview yet, so we save no voice, no answers and no pictures. This page
          changes before that starts.
        </p>
      </Sheet>
      <Sheet title="Questions">
        <p>
          Dvara is a student project of one person. You can reach them on{' '}
          <a href="https://github.com/v1d1tt" className={css.link}>
            GitHub
          </a>
          . Ask there if you want a copy of your data or if something on this page is wrong.
        </p>
      </Sheet>
    </>
  )
}
