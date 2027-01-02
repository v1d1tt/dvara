import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { api, dataOf } from '../../api/client'
import type { components } from '../../api/schema'

export type Profile = components['schemas']['ProfileOut']
export type Fact = components['schemas']['FactOut']
export type Repo = components['schemas']['RepoOut']
export type Source = Fact['source']

export const profileQuery = queryOptions({
  queryKey: ['practice-profile'],
  queryFn: ({ signal }) => dataOf(api.GET('/api/practice/profile', { signal })),
})

/** A change of the setup. Most answers hold the whole setup. After the others it is asked again. */
export function useChange<T>(run: (sent: T) => Promise<Profile | undefined>, then?: () => void) {
  const queries = useQueryClient()
  return useMutation({
    mutationFn: run,
    onSuccess: async (profile) => {
      if (profile) queries.setQueryData(profileQuery.queryKey, profile)
      else await queries.invalidateQueries({ queryKey: profileQuery.queryKey })
      // The page 'Practise' offers the type 'CV and project' only with facts.
      queries.invalidateQueries({ queryKey: ['interview-choices'] })
      then?.()
    },
  })
}
