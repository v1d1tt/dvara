import { queryOptions } from '@tanstack/react-query'
import { api, dataOf, problemOf } from '../api/client'
import type { components } from '../api/schema'
import type { Card, Gap, Guide, Warning } from './guide'

type Schemas = components['schemas']
/** The server sends each field, also one that the page may leave out. */
export type Opening = Omit<Schemas['OpeningOut'], 'guide' | 'missing' | 'warnings'> & {
  guide: Guide
  missing: Gap[]
  warnings: Warning[]
}

export const openingsQuery = (team: string) =>
  queryOptions({
    queryKey: ['openings', 'of', team],
    queryFn: ({ signal }) =>
      dataOf(api.GET('/api/teams/{team}/openings', { signal, params: { path: { team } } })),
  })

export const openingQuery = (opening: string) =>
  queryOptions({
    queryKey: ['openings', opening],
    queryFn: async ({ signal }) =>
      (await dataOf(
        api.GET('/api/openings/{opening}', { signal, params: { path: { opening } } }),
      )) as Opening,
  })

export const countOf = (candidates: number) =>
  candidates === 0
    ? 'No candidates yet'
    : `${candidates} ${candidates === 1 ? 'candidate' : 'candidates'}`

export type Candidate = Schemas['CandidateOut']
export type Attempt = Schemas['AttemptOut']

export const candidatesQuery = (opening: string) =>
  queryOptions({
    queryKey: ['openings', opening, 'candidates'],
    queryFn: ({ signal }) =>
      dataOf(
        api.GET('/api/openings/{opening}/candidates', { signal, params: { path: { opening } } }),
      ),
  })

export const cardsQuery = (opening: string) =>
  queryOptions({
    // The cards change only with a new version of the site.
    queryKey: ['cards'],
    staleTime: Number.POSITIVE_INFINITY,
    queryFn: async ({ signal }) =>
      (await dataOf(
        api.GET('/api/openings/{opening}/cards', { signal, params: { path: { opening } } }),
      )) as Card[],
  })

/** Saved, or somebody else saved first and this is what they saved. */
export type Saved = { opening: Opening; isNewer: boolean }

type Answer = Promise<{ data?: Schemas['OpeningOut']; error?: unknown; response: Response }>

export async function savedOf(call: Answer): Promise<Saved> {
  const { data, error, response } = await call
  if (data) return { opening: data as Opening, isNewer: false }
  const newer = (error as { opening?: Opening } | undefined)?.opening
  if (response.status === 409 && newer) return { opening: newer, isNewer: true }
  throw problemOf(response.status, error)
}
