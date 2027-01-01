import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { csrfToken, Problem } from '../api/client'
import { Button } from '../ui/Button'
import { Field } from '../ui/Field'
import { Wrong } from '../ui/Loaded'
import { Sheet } from '../ui/Page'

/** Only in `pnpm dev`: signs in as anybody. */
export default function TestSignIn() {
  const queries = useQueryClient()
  const [email, setEmail] = useState('asha@example.com')
  const signIn = useMutation({
    mutationFn: async () => {
      const answer = await fetch('/api/test-sign-in', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRFToken': csrfToken() },
        body: JSON.stringify({ email }),
      })
      if (!answer.ok) throw new Problem(answer.status, '')
    },
    onSuccess: () => queries.resetQueries(),
  })
  return (
    <Sheet title="Only on this computer">
      <Field label="Sign in as" value={email} onChange={setEmail} />
      <div>
        <Button look="light" isPending={signIn.isPending} onPress={() => signIn.mutate()}>
          Test sign-in
        </Button>
      </div>
      <Wrong error={signIn.error} />
    </Sheet>
  )
}
