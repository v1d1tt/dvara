import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { PersonOnly } from '../account/Gate'
import { api, dataOf } from '../api/client'
import { Button } from '../ui/Button'
import { Loaded, Wrong } from '../ui/Loaded'
import { PageTitle, Sheet } from '../ui/Page'
import * as css from '../ui/Page.css'
import { forgetToken, keptToken } from './inviteToken'
import { teamsQuery } from './queries'

export function JoinPage() {
  const token = keptToken()
  return (
    <>
      <PageTitle>Join a team</PageTitle>
      {token ? (
        <PersonOnly>
          <Invite key={token} token={token} />
        </PersonOnly>
      ) : (
        <Sheet>
          <p>This page needs an invite link. Open the link again that you got from the team.</p>
        </Sheet>
      )}
    </>
  )
}

function Invite({ token }: { token: string }) {
  const queries = useQueryClient()
  const navigate = useNavigate()
  const invite = useQuery({
    queryKey: ['member-invite', token],
    queryFn: ({ signal }) =>
      dataOf(api.POST('/api/member-invites/open', { body: { token }, signal })),
  })
  const accept = useMutation({
    mutationFn: () => dataOf(api.POST('/api/member-invites/accept', { body: { token } })),
    onSuccess: async ({ id }) => {
      await queries.invalidateQueries({ ...teamsQuery, exact: true, refetchType: 'none' })
      await navigate({ to: '/teams/$team', params: { team: id }, replace: true })
      forgetToken()
    },
  })
  return (
    <Loaded of={invite}>
      {({ team, team_name, owner_name, is_member }) =>
        is_member && !accept.isPending && !accept.isSuccess ? (
          <Sheet>
            <p>You are already a member of '{team_name}'.</p>
            <p>
              <Link to="/teams/$team" params={{ team }} className={css.link}>
                Go to the team
              </Link>
            </p>
          </Sheet>
        ) : (
          <Sheet title={team_name}>
            <p>{owner_name} invites you to this team. You join as a recruiter.</p>
            <p>The members see your name and your email address, and you see theirs.</p>
            <div>
              <Button look="main" isPending={accept.isPending} onPress={() => accept.mutate()}>
                Join the team
              </Button>
            </div>
            <Wrong error={accept.error} />
          </Sheet>
        )
      }
    </Loaded>
  )
}
