import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { PersonOnly } from '../../account/Gate'
import { Loaded } from '../../ui/Loaded'
import { PageTitle, Sheet } from '../../ui/Page'
import * as css from '../../ui/Page.css'
import { CodePart } from './CodePart'
import { PlanPart } from './PlanPart'
import { profileQuery } from './queries'
import { CvPart, JobPart } from './TextPart'

export function SetupPage() {
  return (
    <>
      <PageTitle note="With your CV and your code, the interviewer asks about your own projects. Each part can stay empty, and each one saves by itself.">
        Your setup
      </PageTitle>
      <PersonOnly>
        <Setup />
      </PersonOnly>
    </>
  )
}

function Setup() {
  const profile = useQuery(profileQuery)
  // Here, so that no answer of the server and no change of another part takes a text away.
  const [cv, setCv] = useState('')
  const [job, setJob] = useState('')
  return (
    <Loaded of={profile}>
      {(data) => (
        <>
          <WhatIsSaved />
          <CvPart profile={data} text={cv} setText={setCv} />
          <CodePart profile={data} />
          <JobPart profile={data} text={job} setText={setJob} />
          <PlanPart profile={data} />
          <Sheet>
            <p>
              <Link to="/practise" className={css.link}>
                Go to your interviews
              </Link>
            </p>
          </Sheet>
        </>
      )}
    </Loaded>
  )
}

/** The same facts stand on the privacy page. */
function WhatIsSaved() {
  return (
    <Sheet title="What happens with it">
      <ul className={css.list}>
        <li>
          Cloudflare, or your own account at OpenRouter, reads your text and your files once and
          finds facts in them. Google does not get them.
        </li>
        <li>
          We save the facts, each with the short piece that it comes from. We do not save the CV,
          the job description or the files.
        </li>
        <li>
          You see each fact and can change or delete it. The questions are made only from these
          facts.
        </li>
        <li>
          A question can name your project. With Google switched on, Google gets this question
          together with your answer.
        </li>
      </ul>
      <p>
        <Link to="/privacy" className={css.link}>
          Read the privacy page
        </Link>
      </p>
    </Sheet>
  )
}
