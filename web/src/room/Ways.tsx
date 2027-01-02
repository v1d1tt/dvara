import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { meQuery } from '../account/session'
import { hasNoUnits } from '../api/words'
import { Button } from '../ui/Button'
import { link } from '../ui/Page.css'
import type { Interview } from './calls'
import type { RoomNow, SendToRoom } from './machine'

/** Why the own account gave no answer. */
export const accountProblems = {
  '': '',
  removed: 'Your own account is not connected any more.',
  refused: 'OpenRouter refused the key of your own account.',
  no_money: 'Your account at OpenRouter has no money left.',
}

type Props = { now: RoomNow; send: SendToRoom; interview: Interview }

/** When the payer gives nothing: the other payer. Nothing changes the payer without a press, because
 * one of them costs money. */
export function Ways({ now, send, interview }: Props) {
  // A visitor has no account. In an interview of a team the account of the team pays, and a new
  // try takes free units when that account does not work.
  const hasNoChoice = interview.mode === 'trial' || interview.type === 'guide'
  const noUnits = !interview.own_account && hasNoUnits(now.context.error)
  const noAccount = interview.own_account && now.matches({ interview: 'failed' })
  const me = useQuery({ ...meQuery, enabled: noUnits && !hasNoChoice })
  if (hasNoChoice) return null
  if (noAccount) {
    return (
      <>
        <Button look="light" onPress={() => send({ type: 'PAY', own: false })}>
          Use free units
        </Button>
        {interview.own_account_problem && (
          <Link to="/settings" className={link}>
            Open the settings
          </Link>
        )}
      </>
    )
  }
  if (!noUnits || !me.data) return null
  return me.data.own_account ? (
    <Button look="light" onPress={() => send({ type: 'PAY', own: true })}>
      Use my own account
    </Button>
  ) : (
    <Link to="/settings" className={link}>
      Connect your own account
    </Link>
  )
}
