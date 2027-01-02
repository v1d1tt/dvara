import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { meQuery } from '../account/session'
import { api, dataOf } from '../api/client'
import type { components } from '../api/schema'
import { deviceVoice, openDeviceVoice } from './deviceVoice'
import { openSound } from './player'
import { loadVoice, type VoiceName } from './speaker'

type Change = Pick<components['schemas']['MeChange'], 'voice_on' | 'voice' | 'only_i_end'>

/** A phone has little memory for the model, and its own voice is good. So it is the first choice. */
const isPhone = () => window.matchMedia('(pointer: coarse)').matches

export type VoiceChoice = {
  isOn: boolean
  voice: VoiceName
  onlyIEnd: boolean
  /** Empty until the browser gives its list. */
  hasDeviceVoice?: boolean
  change: (change: Change) => void
  isSaved: boolean
  error: unknown
}

const PLACE = 'voice-choice'

/** The same for a candidate, who has no settings: the choice stays in this tab. */
export function useTabVoiceChoice(): VoiceChoice {
  const { voice: first, hasDeviceVoice } = useVoiceChoice(false)
  const [mine, setMine] = useState<Change>(() => JSON.parse(sessionStorage.getItem(PLACE) ?? '{}'))
  return {
    isOn: mine.voice_on ?? false,
    voice: mine.voice ?? first,
    onlyIEnd: mine.only_i_end ?? false,
    hasDeviceVoice,
    change: (change) => {
      const next = { ...mine, ...change }
      sessionStorage.setItem(PLACE, JSON.stringify(next))
      setMine(next)
    },
    isSaved: false,
    error: null,
  }
}

/** How the person wants to do interviews. The server keeps it for the next one. */
export function useVoiceChoice(enabled = true): VoiceChoice {
  const me = useQuery({ ...meQuery, enabled }).data
  const queries = useQueryClient()
  const [hasDeviceVoice, setDeviceVoice] = useState<boolean>()
  useEffect(() => {
    void deviceVoice().then((voice) => setDeviceVoice(voice !== undefined))
  }, [])

  const save = useMutation({
    mutationFn: (body: Change) => dataOf(api.PATCH('/api/me', { body })),
    onMutate: (change) => {
      // The page shows the wish at once. It counts for this visit also when nobody saves it.
      queries.setQueryData(meQuery.queryKey, (old) => old && ({ ...old, ...change } as typeof old))
    },
    // A press before the page knows the person would be lost: then `old` is empty.
    onSuccess: (me) => queries.setQueryData(meQuery.queryKey, me),
  })

  const first: VoiceName = hasDeviceVoice && isPhone() ? 'device' : 'delia'
  return {
    isOn: me?.voice_on ?? false,
    voice: me?.voice ?? first,
    onlyIEnd: me?.only_i_end ?? false,
    hasDeviceVoice,
    change: (change: Change) => save.mutate(change),
    isSaved: save.isSuccess,
    error: save.error,
  }
}

/** Call it inside a click that begins the voice: some browsers allow sound only then. */
export function openMouth(voice: VoiceName) {
  openSound()
  openDeviceVoice()
  if (voice !== 'device') void loadVoice()
}
