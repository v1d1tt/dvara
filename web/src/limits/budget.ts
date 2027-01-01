import { queryOptions } from '@tanstack/react-query'
import { api, dataOf } from '../api/client'

/** If a new start gets free units now, and when the units of a new day are there. */
export const budgetQuery = queryOptions({
  queryKey: ['budget'],
  queryFn: ({ signal }) => dataOf(api.GET('/api/budget', { signal })),
})
