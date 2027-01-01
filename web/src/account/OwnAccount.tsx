import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { api, dataOf, done } from '../api/client'
import type { components } from '../api/schema'
import { Button } from '../ui/Button'
import { Confirm } from '../ui/Confirm'
import { Wrong } from '../ui/Loaded'
import { Sheet } from '../ui/Page'
import * as css from '../ui/Page.css'

type Props = {
  account: components['schemas']['OwnAccountOut'] | null
  /** The account of a team. Without it, the account of the person. */
  team?: string
  /** What the address says after the way back from OpenRouter. */
  came: string | undefined
  /** What the account does here. */
  children: ReactNode
}

/** An own account at OpenRouter. The page never sees the key, only its last 4 characters. */
export function OwnAccount({ account, team, came, children }: Props) {
  const queries = useQueryClient()
  const params = { path: { team: team ?? '' } }
  const connect = useMutation({
    mutationFn: () =>
      dataOf(
        team
          ? api.POST('/api/teams/{team}/own-account', { params })
          : api.POST('/api/me/own-account'),
      ),
    onSuccess: ({ address }) => window.location.assign(address),
  })
  const remove = useMutation({
    mutationFn: () =>
      done(
        team
          ? api.DELETE('/api/teams/{team}/own-account', { params })
          : api.DELETE('/api/me/own-account'),
      ),
    onSuccess: async () => {
      await queries.invalidateQueries({ queryKey: team ? ['teams', team] : ['me'] })
      await queries.invalidateQueries({ queryKey: ['interview-choices'] })
    },
  })
  return (
    <Sheet title="Own account" id="own-account">
      {children}
      <ul className={css.list}>
        <li>It costs money at OpenRouter. Dvara gets none of it.</li>
        <li>
          Dvara uses two open models there: Gemma 4 26B, and gpt-oss-120b as its backup. It asks
          only for providers that do not keep your texts and do not train on them.
        </li>
        <li>Dvara saves the key encrypted. You can give it a limit in dollars at OpenRouter.</li>
      </ul>
      {came === 'failed' && (
        <p role="alert" className={css.problem}>
          OpenRouter is not connected. You stopped it, or it took too long. Try again.
        </p>
      )}
      {account && (
        <p role="status">
          {account.works ? (
            <>
              OpenRouter is connected. The key ends with{' '}
              <span className={css.strong}>{account.last_four}</span>.
            </>
          ) : (
            'Dvara cannot read the saved key any more. Connect again.'
          )}
        </p>
      )}
      <div className={css.actions}>
        {!account?.works && (
          <Button
            look="light"
            isPending={connect.isPending || connect.isSuccess}
            onPress={() => connect.mutate()}
          >
            {account ? 'Connect again' : 'Connect OpenRouter'}
          </Button>
        )}
        {account && (
          <Confirm
            label="Remove"
            name="Remove the own account"
            question="Dvara deletes the key at once. An interview that runs on it stops, and then asks how to go on."
            yes="Remove the key"
            run={() => remove.mutate()}
            isPending={remove.isPending}
            error={remove.error}
          />
        )}
      </div>
      {(account || remove.isSuccess) && (
        <p className={css.small}>
          {remove.isSuccess && !account && 'Dvara deleted the key. '}
          At OpenRouter the key stays until you delete it on{' '}
          <a href="https://openrouter.ai/settings/keys" className={css.link}>
            the page with your keys
          </a>
          .
        </p>
      )}
      <Wrong error={connect.error} />
    </Sheet>
  )
}
