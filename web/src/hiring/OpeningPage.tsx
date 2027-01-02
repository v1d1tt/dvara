import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { getRouteApi, Link, useBlocker, useNavigate } from '@tanstack/react-router'
import { useCallback, useRef, useState } from 'react'
import { PersonOnly } from '../account/Gate'
import { api, dataOf, done, Problem } from '../api/client'
import { Button } from '../ui/Button'
import { Loaded, Wrong } from '../ui/Loaded'
import { PageTitle, Sheet } from '../ui/Page'
import * as page from '../ui/Page.css'
import { TypeToDelete } from '../ui/TypeToDelete'
import { Candidates, TestRun } from './Candidates'
import { Details } from './Details'
import { GuideEditor } from './GuideEditor'
import { countOf, type Opening, openingQuery, openingsQuery } from './queries'

export function OpeningPage() {
  const { opening } = getRouteApi('/openings/$opening').useParams()
  return (
    <PersonOnly>
      {/* Another opening is another page: no typed text goes along. */}
      <OneOpening key={opening} id={opening} />
    </PersonOnly>
  )
}

function OneOpening({ id }: { id: string }) {
  const opening = useQuery(openingQuery(id))
  const isGone = opening.error instanceof Problem && [404, 422].includes(opening.error.status)
  if (isGone) {
    return (
      <>
        <PageTitle>This opening is not here</PageTitle>
        <p>
          It does not exist, or you are not a member of its team.{' '}
          <Link to="/teams" className={page.link}>
            Go to your teams
          </Link>
        </p>
      </>
    )
  }
  return (
    <Loaded of={opening}>
      {(data) => (
        <>
          <PageTitle
            note={
              <>
                {data.state === 'open' ? 'Open' : 'Closed'}.{' '}
                <a href="#candidates" className={page.link}>
                  {countOf(data.candidates)}
                </a>
                {'. '}
                <Link
                  to="/teams/$team/openings"
                  params={{ team: data.team_id }}
                  className={page.link}
                >
                  All openings of {data.team_name}
                </Link>
              </>
            }
          >
            {data.title}
          </PageTitle>
          <Parts opening={data} />
        </>
      )}
    </Loaded>
  )
}

function Parts({ opening }: { opening: Opening }) {
  const dirty = useRef({ details: false, guide: false })
  const isDirty = () => dirty.current.details || dirty.current.guide
  const onDetails = useCallback((value: boolean) => {
    dirty.current.details = value
  }, [])
  const [isGuideSaved, setGuideSaved] = useState(true)
  const onGuide = useCallback((value: boolean) => {
    dirty.current.guide = value
    setGuideSaved(!value)
  }, [])
  useBlocker({
    shouldBlockFn: () =>
      isDirty() && !window.confirm('Some text on this page is not saved. Leave the page?'),
    enableBeforeUnload: isDirty,
  })

  return (
    <>
      <Details opening={opening} onDirty={onDetails} />
      <GuideEditor opening={opening} onDirty={onGuide} />
      <TestRun opening={opening} isGuideSaved={isGuideSaved} />
      <Candidates opening={opening} isGuideSaved={isGuideSaved} />
      <Rest
        opening={opening}
        forget={() => {
          dirty.current = { details: false, guide: false }
        }}
      />
    </>
  )
}

/** Copy and delete. `forget` drops unsaved text when the opening goes away. */
function Rest({ opening, forget }: { opening: Opening; forget: () => void }) {
  const queries = useQueryClient()
  const navigate = useNavigate()
  const [title, setTitle] = useState('')
  const [key, setKey] = useState(() => crypto.randomUUID())
  const path = { opening: opening.id }
  const copy = useMutation({
    mutationFn: () =>
      dataOf(api.POST('/api/openings/{opening}/copy', { params: { path }, body: { key } })),
    onSuccess: async ({ id }) => {
      setKey(crypto.randomUUID())
      await queries.invalidateQueries({ queryKey: openingsQuery(opening.team_id).queryKey })
      await navigate({ to: '/openings/$opening', params: { opening: id } })
    },
  })
  const remove = useMutation({
    mutationFn: () =>
      done(
        api.DELETE('/api/openings/{opening}', { params: { path }, body: { title: opening.title } }),
      ),
    onSuccess: async () => {
      forget()
      await queries.invalidateQueries({ queryKey: openingsQuery(opening.team_id).queryKey })
      await navigate({
        to: '/teams/$team/openings',
        params: { team: opening.team_id },
        replace: true,
      })
      queries.removeQueries({ queryKey: openingQuery(opening.id).queryKey })
    },
  })

  return (
    <>
      <Sheet title="Copy the opening">
        <p>A new opening with the same texts and guide. Its guide is not locked.</p>
        <div className={page.actions}>
          <Button look="light" isPending={copy.isPending} onPress={() => copy.mutate()}>
            Copy the opening
          </Button>
        </div>
        <Wrong error={copy.error} />
      </Sheet>
      {opening.role === 'owner' && (
        <Sheet title="Delete the opening">
          <div className={page.actions}>
            <TypeToDelete
              label="Delete the opening"
              lost="The opening, its guide, its candidates and all their answers go away at once, for all members. Nobody can bring them back."
              word={opening.title}
              value={title}
              onChange={setTitle}
              run={() => remove.mutate()}
              isPending={remove.isPending}
              error={remove.error}
            />
          </div>
        </Sheet>
      )}
    </>
  )
}
