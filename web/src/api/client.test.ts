import { afterEach, expect, it, vi } from 'vitest'
import { api } from './client'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('ends a call that gets no answer in 15 s', async () => {
  const limit = new AbortController()
  const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(limit.signal)
  vi.stubGlobal(
    'fetch',
    (_: Request, { signal }: { signal: AbortSignal }) =>
      new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason))),
  )

  const call = api.GET('/api/health')
  limit.abort(new DOMException('Too late', 'TimeoutError'))

  await expect(call).rejects.toThrow('Too late')
  expect(timeout).toHaveBeenCalledWith(15_000)
})
