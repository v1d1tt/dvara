import { useMutation, useQuery } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import { type ReactNode, useEffect, useState } from 'react'
import { api, dataOf, done, Problem } from '../../api/client'
import type { components } from '../../api/schema'
import { Plain } from '../../room/Around'
import { take } from '../../room/calls'
import { saveDraft } from '../../room/draft'
import { Room } from '../../room/RoomPage'
import { Button } from '../../ui/Button'
import { Confirm } from '../../ui/Confirm'
import { Loaded } from '../../ui/Loaded'
import { PageTitle, Sheet } from '../../ui/Page'
import { CvSheet } from './CvSheet'
import { forgetCandidateToken } from './token'
import { Welcome } from './Welcome'

export type Link = components['schemas']['LinkOut']

// A candidate has no account. So these pages have no menu, only the name at the top.
const OfCandidate = ({ children }: { children: ReactNode }) => (
  <Plain of={{ mode: 'candidate', opening: null }}>{children}</Plain>
)

export function CandidatePage() {
  // Somebody can open a second link in the same tab.
  const { token } = getRouteApi('/i').useRouteContext()
  const [saidNo, setSaidNo] = useState<string | null>(null)
  if (token && saidNo === token) return <SaidNo />
  if (token) return <WithLink key={token} token={token} onNo={() => setSaidNo(token)} />
  return (
    <OfCandidate>
      <PageTitle>Your interview</PageTitle>
      <Sheet>
        <p>This page needs your link. Open the link again that you got from the team.</p>
      </Sheet>
    </OfCandidate>
  )
}

function WithLink({ token, onNo }: { token: string; onNo: () => void }) {
  // Each call of `open` gives the interview to this browser. So it runs only when the person opens
  // the page or presses a button, never because the window got the focus again.
  const link = useQuery({
    queryKey: ['candidate', token],
    queryFn: ({ signal }) => dataOf(api.POST('/api/candidate/open', { body: { token }, signal })),
    staleTime: Number.POSITIVE_INFINITY,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  const [visit, setVisit] = useState(0)
  const [agreed, setAgreed] = useState<Link | null>(null)
  const data = agreed ?? link.data
  const interview = data?.interview ?? null

  // A look when the person comes back to this window: an old browser says so before they type.
  const here = useQuery({
    queryKey: ['candidate-here', interview, visit],
    queryFn: async ({ signal }) => {
      const params = { path: { interview: interview ?? '' } }
      await dataOf(api.GET('/api/interviews/{interview}', { params, signal }))
      return true
    },
    enabled: interview !== null,
    initialData: true,
    staleTime: Number.POSITIVE_INFINITY,
    refetchOnWindowFocus: 'always',
  })

  async function sayNo() {
    await done(api.POST('/api/candidate/decline', { body: { token } }))
    forgetCandidateToken()
    if (interview) setTimeout(() => saveDraft(interview, null))
    onNo()
  }

  const isClosed = link.error instanceof Problem && link.error.status === 404
  if (isClosed) return <ClosedLink sayNo={sayNo} />
  if (!data) {
    return (
      <OfCandidate>
        <PageTitle>Your interview</PageTitle>
        <Loaded of={link}>{() => null}</Loaded>
      </OfCandidate>
    )
  }
  if (!data.interview) {
    return (
      <OfCandidate>
        <Welcome token={token} link={data} onYes={setAgreed} no={<No sayNo={sayNo} />} />
      </OfCandidate>
    )
  }

  const lost = (error: unknown) => (
    <Elsewhere
      isElsewhere={error instanceof Problem && error.status === 401}
      isPending={link.isFetching}
      goOn={async () => {
        const { data } = await link.refetch()
        if (!data) return
        setAgreed(null)
        setVisit(visit + 1)
      }}
    />
  )
  if (here.error instanceof Problem && here.error.status === 401) return lost(here.error)
  return (
    <Room
      key={`${data.interview} ${visit}`}
      id={data.interview}
      guest={{
        title: data.title,
        teamName: data.team_name,
        minutesForAnAnswer: data.minutes_for_an_answer,
        endsAt: data.ends_at,
        cv: data.asks_about_cv && <CvSheet isSaved={data.has_cv} />,
        sayNo,
        wayOut: (
          <Sheet title="If you do not want this interview">
            <No sayNo={sayNo} />
          </Sheet>
        ),
        lastPage: <LastPage link={data} interview={data.interview} sayNo={sayNo} />,
        lost,
      }}
    />
  )
}

type WithNo = { sayNo: () => Promise<void> }

/** Two presses at every place: the button and the one that asks once more. */
function No({ sayNo, label = 'Say no to the interview' }: WithNo & { label?: string }) {
  const no = useMutation({ mutationFn: sayNo })
  return (
    <div>
      <Confirm
        label={label}
        question="We delete your name and all that you gave us, at once. Nobody can bring it back. The team sees that you said no, and the day."
        yes="Say no and delete all"
        run={() => no.mutate()}
        isPending={no.isPending}
        error={no.error}
      />
    </div>
  )
}

/** The same words for each reason, so that nobody learns from it if a link exists. */
function ClosedLink({ sayNo }: WithNo) {
  return (
    <OfCandidate>
      <PageTitle>This link does not open an interview</PageTitle>
      <Sheet>
        <p>
          It can be over, stopped or already used, or a part of it is missing. Ask the person who
          sent it to you.
        </p>
      </Sheet>
      <Sheet title="If you gave answers with this link">
        <p>You can still delete them.</p>
        <No sayNo={sayNo} label="Delete all my answers" />
      </Sheet>
    </OfCandidate>
  )
}

type ElsewhereProps = { isElsewhere: boolean; isPending: boolean; goOn: () => void }

function Elsewhere({ isElsewhere, isPending, goOn }: ElsewhereProps) {
  return (
    <OfCandidate>
      <PageTitle>
        {isElsewhere ? 'Your interview is open in another browser' : 'This interview does not open'}
      </PageTitle>
      <Sheet>
        <p role="status">
          {isElsewhere
            ? 'Only the newest browser can go on. Your sent answers are safe.'
            : 'Something changed. Open your link again to see what.'}
        </p>
        <div>
          <Button look="main" isPending={isPending} onPress={goOn}>
            {isElsewhere ? 'Go on here' : 'Open it again'}
          </Button>
        </div>
      </Sheet>
    </OfCandidate>
  )
}

function LastPage({ link, interview, sayNo }: WithNo & { link: Link; interview: string }) {
  // The team gets a report. Its texts are written now, and the candidate does not wait for them.
  useEffect(() => {
    const { signal } = new AbortController()
    take(interview, { do: 'continue' }, signal).catch(() => undefined)
  }, [interview])
  return (
    <OfCandidate>
      <PageTitle note={`${link.title}, ${link.team_name}.`}>Thank you, this is the end</PageTitle>
      <Sheet title="What happens next">
        <p style={{ whiteSpace: 'pre-line' }}>
          {link.next_steps || 'The team did not write what happens next. You can ask them.'}
        </p>
        {link.contact_line && <p>Do you have a question? {link.contact_line}</p>}
        <p>Dvara does not decide about you. The people in the team decide.</p>
      </Sheet>
      <Sheet title="Your answers">
        <p>
          They are saved. We delete them 180 days after the interview. You can also delete them now,
          and then the team cannot use this interview.
        </p>
        <No sayNo={sayNo} label="Delete all my answers" />
      </Sheet>
    </OfCandidate>
  )
}

function SaidNo() {
  return (
    <OfCandidate>
      <PageTitle>You said no</PageTitle>
      <Sheet>
        <p role="status">
          We deleted your name and all that you gave us. The team sees that you said no, and the
          day. You can close this page.
        </p>
      </Sheet>
    </OfCandidate>
  )
}
