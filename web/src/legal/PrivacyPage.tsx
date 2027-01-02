import { Link } from '@tanstack/react-router'
import { PageTitle, Sheet } from '../ui/Page'
import * as css from '../ui/Page.css'

/** The facts of this page come from docs/PRD.md, section 11. A change there needs a change here. */
export function PrivacyPage() {
  return (
    <>
      <PageTitle note="What Dvara saves about you today, where it is, and when it goes away. Last change: 2 January 2027.">
        Privacy
      </PageTitle>
      <Sheet title="The short form">
        <ul className={css.list}>
          <li>
            We save your name, your email address, your teams, your setup and your practice
            interviews. We show no ads and sell nothing.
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
            or Google gives us, and we do not use it to read your repos, contacts or files.
          </li>
          <li>
            <strong>Your sign-ins:</strong> a random number for each browser. It ends after 14 days
            or when you sign out.
          </li>
          <li>
            <strong>Your teams:</strong> names, contact lines, who is a member, and invite links. We
            save only a fingerprint of a link, and we delete it 30 days after the link ended.
          </li>
          <li>
            <strong>Openings of your teams:</strong> the title, the job description, the contact
            line, what happens next, the guide of the interview, and who saved it last. For each
            candidate also the label that your team writes, the last day of the link, the extra time
            and the reason for a new attempt. An opening stays until the owner deletes it or the
            team.
          </li>
          <li>
            <strong>Your setup,</strong> if you fill it in: facts about your work, each with its
            project, the short piece of your CV, code or job description that it comes from, and for
            code also the lines around it. Also the name, the commit and the file names of each
            repo, and your plan: the day of the interview, the level and the minutes for each day.
            We do not save the text of your CV, the job description or your files. Your browser
            reads the PDF, and it never comes to us. All of it stays until you delete it on the
            setup page.
          </li>
          <li>
            <strong>Your interviews:</strong> the questions, your answers, the hints, the times, and
            which points each answer shows. Also your report: the scores, the sentences that prove
            them, and the explanations. All of it stays until you delete the interview.
          </li>
          <li>
            <strong>Your test runs</strong> of an opening: the same as an interview. Only you see
            the report. We delete a test run 180 days after its last day, or earlier with the
            opening, the team or your account.
          </li>
          <li>
            <strong>Your code in a coding interview:</strong> the newest code in each language, the
            code at each answer and at your last 20 test runs, and which tests passed. It stays
            until you delete the interview. The program itself runs only in your browser.
          </li>
          <li>
            <strong>How you answered:</strong> for each answer, how often and how long you left the
            tab, how many characters you pasted, and when your answer began. In practice nobody else
            sees this.
          </li>
          <li>
            <strong>If you speak:</strong> the text of each piece of your speech as the listener
            heard it, its length, and your settings for the voice. We never save the sound.
          </li>
          <li>
            <strong>Your own account at OpenRouter,</strong> if you connect one: the key that
            OpenRouter gives us, encrypted, and its last 4 characters. A page shows only these 4.
          </li>
          <li>
            <strong>Your starts:</strong> that you started an interview, let us find facts in a text
            or asked for a drafted guide today, with a fingerprint of your email address, to count
            the free ones of the day. For a drafted guide, a candidate and a test run there is a
            fingerprint of the team. When the own account of a team pays, we save only that one. We
            also count your calls in each minute. Both go away within 24 hours after the end of the
            day.
          </li>
        </ul>
      </Sheet>
      <Sheet title="If a team invites you to an interview">
        <ul className={css.list}>
          <li>
            You need no account. Until you agree, we save only that somebody opened your link, and
            when.
          </li>
          <li>
            After your yes we save the name that you type, the version of the text that you agreed
            to, and the time. Then the questions, your answers, the hints, the times, how you
            answered, and the text of your words if you speak. Also the points, the scores and the
            explanations that come from your answers.
          </li>
          <li>
            If you add your CV, we save its text. The file stays on your device. The interviewer can
            read one line of it to you before a question. No AI service gets it.
          </li>
          <li>The members of the team may see all of this. They decide, and Dvara does not.</li>
          <li>
            Cloudflare Workers AI gets your answers and, if you speak, the sound. If the team has an
            own account at OpenRouter, companies there do this work. If that account does not work,
            Cloudflare does it. Google never gets your answers.
          </li>
          <li>
            Before a model reads an answer, a fixed rule takes out your name, email address, phone
            number, links and college. It works on text, so it cannot take anything out of the
            sound. It can also miss something in the text.
          </li>
          <li>
            You can say no at any time, also after the interview, with the same link and two clicks.
            Then we delete all of this at once, from every attempt. The team sees only its label for
            you, that you said no, and the day. These go away 180 days later.
          </li>
          <li>
            We delete everything 180 days after the interview. It goes away earlier if the team
            deletes the opening or itself.
          </li>
          <li>
            We save only a fingerprint of your link. A cookie opens this one interview and nothing
            else. It ends one day after the last day of your link.
          </li>
        </ul>
      </Sheet>
      <Sheet title="If you try one question without an account">
        <ul className={css.list}>
          <li>
            We save the question, your answers and the points that they show. All of it goes away
            within 24 hours.
          </li>
          <li>
            A cookie in your browser opens this one question and nothing else. It ends after 24
            hours.
          </li>
          <li>
            Only Cloudflare Workers AI reads these answers. They never go to Google or OpenRouter.
          </li>
          <li>
            We count the questions of each network address, so that one person cannot use up the
            free units of all. For this we save a fingerprint of the address, not the address.
            Without a secret key of our server nobody can find the address behind it. The day ends
            at 00:00 UTC, and a job deletes the fingerprints of that day within the next hours, at
            the latest before the next day ends.
          </li>
        </ul>
      </Sheet>
      <Sheet title="Who sees it">
        <ul className={css.list}>
          <li>The members of a team see the name and the email address of each other.</li>
          <li>If you open an invite link, you see the name of the team and of its owner.</li>
          <li>
            Only the members of a team see its openings and its candidates. A candidate sees the
            title, the contact line, what happens next, the names of the skills and the questions.
          </li>
          <li>Nobody in your teams sees your practice interviews.</li>
          <li>
            The person who runs Dvara can read the database, to repair it. No other person can.
          </li>
        </ul>
      </Sheet>
      <Sheet title="Which AI services read your answers">
        <ul className={css.list}>
          <li>
            <strong>Google Gemini</strong> gets the question, its points and your answer, to find
            out which points the answer shows. We use the free service of Google. Google can use
            these texts to make its products better, and people at Google can read them. So do not
            write private things in an answer.
          </li>
          <li>
            You can switch Google off in the{' '}
            <Link to="/settings" className={css.link}>
              settings
            </Link>
            . It counts from your next answer on.
          </li>
          <li>
            <strong>In a coding interview,</strong> Google Gemini also gets the problem and your
            code with each answer, without the comments. With Google switched off, only Cloudflare
            Workers AI gets them. On your own account, OpenRouter gets them. So do not write private
            things in your code.
          </li>
          <li>
            <strong>Cloudflare Workers AI</strong> gets the question and your answer, to write a
            short sentence before the next question. It also finds the points when Google is
            switched off or does not answer. At the end it gets your answers again, to explain your
            scores in the report. Google never writes the report. Cloudflare says that it does not
            train on these texts and does not keep them.
          </li>
          <li>
            <strong>OpenRouter</strong> gets the same texts in their place, and only when an
            interview runs on your own account there. It gives them to a company that runs the
            model. We ask only for companies that do not keep the texts and do not train on them.
            What OpenRouter itself saves about your account stands in its own rules.
          </li>
          <li>
            <strong>If you speak,</strong> Cloudflare Workers AI also gets the sound, cut into
            pieces of at most 20 seconds, and the technical words of the question. It turns the
            sound into text. On your own account, OpenRouter gets the sound in its place. The sound
            goes through our server, and we never write it down there. Cloudflare says that it does
            not keep it, and at OpenRouter we ask only for companies that do not keep it.
          </li>
          <li>
            The voice of the interviewer runs in your browser. So no service gets the sentences that
            it speaks.
          </li>
          <li>
            <strong>For your setup,</strong> Cloudflare Workers AI gets the text of your CV, the job
            description and the files that you choose, once, to find the facts. Before an interview
            about your own work it gets some of these facts and lines of your code again, to write
            the questions. With your own account, OpenRouter gets them in its place. Google never
            gets them. But a question can name your project or a file, and with Google switched on,
            Google gets this question with your answer.
          </li>
          <li>
            <strong>For a drafted guide,</strong> Cloudflare Workers AI gets the title, the job
            description and the wishes of the opening. With an own account of the team, OpenRouter
            gets them in its place. Google never gets them. So do not write names of people or
            private things in them.
          </li>
          <li>None of them gets your name or your email address from us.</li>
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
            short time. In our database we save only fingerprints of it, for the limits of visitors
            and of the sign-in.
          </li>
          <li>GitHub or Google know that you signed in to Dvara.</li>
          <li>
            If you add a repo, your browser reads it from GitHub, without an account. GitHub sees
            your IP address and the name of the repo then.
          </li>
          <li>
            If you choose the voice Delia or Aditya, your browser loads its files from Hugging Face,
            in most cases only once. Hugging Face sees your IP address then.
          </li>
        </ul>
      </Sheet>
      <Sheet title="Cookies">
        <p>
          We use three cookies, and the site does not work without them. One keeps you signed in.
          One stops a foreign site from sending orders in your name. The third one is only for
          people without an account: visitors who try one question, for 24 hours, and candidates,
          until one day after the last day of their link. The page also keeps an opened invite link
          in the tab until you join, say no or close the tab. An answer that you did not send yet
          stays in the tab too, until you send it or close the tab. The same is true for code that
          is not saved yet, and for the output of your last run.
        </p>
        <p>
          If you choose C++ or Python in a coding interview, the compiler stays in your browser: 27
          MB for C++ and 6 MB for Python. It holds nothing about you. It goes away when you delete
          the data of this site in the browser.
        </p>
        <p>
          If you choose the voice Delia or Aditya, its files stay in your browser, about 70 MB. They
          hold nothing about you. They go away when you delete the data of this site in the browser.
        </p>
      </Sheet>
      <Sheet title="When you delete something">
        <p>You can delete each interview on the page 'Practise'. It goes away at once.</p>
        <p>
          You can delete your CV, each repo, the job and each fact on the setup page. They go away
          at once. Questions that were made from them stay with their interview until you delete it.
        </p>
        <p>
          If you remove your own account at OpenRouter in the settings, we delete the key at once.
          At OpenRouter the key stays until you delete it there.
        </p>
        <p>
          If you delete your account, we delete all rows with your data at once. If you own a team,
          you first choose a new owner or delete the team. Texts that you wrote for an opening of
          another person's team stay with the team, without your name.
        </p>
        <p>
          One thing stays a little longer in both cases: that somebody with this fingerprint started
          an interview, let us find facts or asked for a drafted guide today. Else a new account
          would start a new day. It goes away within 24 hours after the end of the day.
        </p>
        <p>
          Two kinds of technical copies can hold it a little longer. The database can go back up to
          6 hours, so that we can repair a mistake. And when we test a new version of Dvara, it
          works on a copy of the database. We delete that copy when the test is over, in most cases
          after a few days.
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
