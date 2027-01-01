import { queryOptions } from '@tanstack/react-query'
import { api, dataOf } from '../api/client'

export const teamsQuery = queryOptions({
  queryKey: ['teams'],
  queryFn: ({ signal }) => dataOf(api.GET('/api/teams', { signal })),
})

export const teamQuery = (team: string) =>
  queryOptions({
    queryKey: ['teams', team],
    queryFn: ({ signal }) =>
      dataOf(api.GET('/api/teams/{team}', { signal, params: { path: { team } } })),
  })

export const roleNames: Record<string, string> = { owner: 'Owner', recruiter: 'Recruiter' }

const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long' })
const moment = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'long',
  hour: '2-digit',
  minute: '2-digit',
})
export const momentOf = (when: string) => moment.format(new Date(when))
export const dayOf = (when: string) => day.format(new Date(when))
