import { queryOptions, useQuery } from '@tanstack/react-query'
import { api, dataOf } from '../api/client'

/** Is somebody signed in, and which ways to sign in are ready. Never an error for a visitor. */
export const signInQuery = queryOptions({
  queryKey: ['sign-in'],
  queryFn: ({ signal }) => dataOf(api.GET('/api/sign-in', { signal })),
})

export const meQuery = queryOptions({
  queryKey: ['me'],
  queryFn: ({ signal }) => dataOf(api.GET('/api/me', { signal })),
})

export const useSignIn = () => useQuery(signInQuery)
export const useMe = () => useQuery(meQuery)

/** The path that the person wanted to see, when it is a page of our own site. */
export function ownPath(wanted: unknown): string | undefined {
  if (typeof wanted !== 'string' || !wanted.startsWith('/')) return undefined
  try {
    const url = new URL(wanted, window.location.origin)
    if (url.origin !== window.location.origin) return undefined
    return url.pathname + url.search
  } catch {
    return undefined
  }
}

export const START = '/practise'
