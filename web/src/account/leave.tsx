import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { api, done } from '../api/client'
import { Button } from '../ui/Button'
import { Confirm } from '../ui/Confirm'
import { Wrong } from '../ui/Loaded'
import { TypeToDelete } from '../ui/TypeToDelete'

/** The browser loads the first page anew, so nothing of the person stays in the memory. */
function useLeave(call: () => Promise<void>) {
  return useMutation({
    mutationFn: call,
    onSuccess: () => {
      sessionStorage.clear()
      window.location.replace('/')
    },
  })
}

export function SignOut() {
  const leave = useLeave(() => done(api.DELETE('/api/me/session')))
  return (
    <>
      <Button look="light" isPending={leave.isPending} onPress={() => leave.mutate()}>
        Sign out
      </Button>
      <Wrong error={leave.error} />
    </>
  )
}

export function SignOutEverywhere() {
  const leave = useLeave(() => done(api.DELETE('/api/me/sessions')))
  return (
    <Confirm
      label="Sign out everywhere"
      question="This ends the sign-in in all browsers, also in this one."
      yes="Sign out everywhere"
      run={() => leave.mutate()}
      isPending={leave.isPending}
      error={leave.error}
    />
  )
}

export function DeleteAccount() {
  const [word, setWord] = useState('')
  const leave = useLeave(() => done(api.DELETE('/api/me', { body: { word: 'delete' } })))
  return (
    <TypeToDelete
      label="Delete my account"
      lost="Your name, your email, your sign-ins and your places in teams go away at once. Nobody can bring them back."
      word="delete"
      value={word}
      onChange={setWord}
      run={() => leave.mutate()}
      isPending={leave.isPending}
      error={leave.error}
    />
  )
}
