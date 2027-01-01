import { useSyncExternalStore } from 'react'
import spellings from '../../../server/content/spoken.json' with { type: 'json' }
import { speakWithDevice } from './deviceVoice'
import { numbers } from './numbers'
import { pause, play } from './player'

/** `device` is the own voice of the computer or phone. */
export type VoiceName = 'delia' | 'aditya' | 'device'
type Model = Awaited<ReturnType<typeof import('./phonon').load>>

/** `part` is the part of the model that is here, from 0 to 1. */
export type VoiceState = { is: 'not_loaded' | 'loading' | 'ready' | 'failed'; part: number }

let state: VoiceState = { is: 'not_loaded', part: 0 }
const listeners = new Set<() => void>()
function now(is: VoiceState['is'], part = 0) {
  state = { is, part }
  for (const listener of listeners) listener()
}

export const useVoiceState = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => state,
  )

let model: Promise<Model | null> | undefined

/** Loads the model once for all pages. Null: it does not work in this browser. */
export function loadVoice(): Promise<Model | null> {
  if (state.is === 'failed') model = undefined
  model ??= (async () => {
    now('loading')
    try {
      const { load } = await import('./phonon')
      const loaded = await load((part) => now('loading', part))
      now('ready', 1)
      return loaded
    } catch {
      now('failed')
      return null
    }
  })()
  return model
}

/** A voice says some technical words wrong. It gets another spelling, the page keeps the right one. */
export function spelled(text: string, voice: VoiceName): string {
  if (voice === 'device') return text
  return Object.entries<string>(spellings[voice]).reduce(
    (now, [word, spoken]) =>
      now.replaceAll(new RegExp(`(?<!\\w)${word.replace(/\W/g, '\\$&')}(?!\\w)`, 'g'), spoken),
    text,
  )
}

export const sentencesOf = (text: string): string[] =>
  Array.from(new Intl.Segmenter('en', { granularity: 'sentence' }).segment(text), ({ segment }) =>
    segment.trim(),
  ).filter(Boolean)

/** Speaks and resolves after the last word. The signal stops it at once. While the model is still
 * on its way, it says nothing: the question is on the page too. */
export async function speak(text: string, voice: VoiceName, signal: AbortSignal): Promise<void> {
  const sentences = sentencesOf(spelled(text, voice))
  if (voice !== 'device') {
    const wait = pause(numbers.waitForVoice * 1000, signal)
    const loaded = await Promise.race([loadVoice(), wait])
    if (signal.aborted || loaded === undefined) return
    if (loaded) {
      try {
        // The voice works on all sentences one after the other, and plays the first one at once.
        const sounds = sentences.map((sentence) => loaded.stream(sentence, { voice, signal }))
        return await play(oneAfterTheOther(sounds), signal)
      } catch {
        now('failed')
      }
    }
  }
  if (!signal.aborted) await speakWithDevice(sentences, signal)
}

async function* oneAfterTheOther(sounds: AsyncIterable<Float32Array>[]) {
  for (const sound of sounds) yield* sound
}
