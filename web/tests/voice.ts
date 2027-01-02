import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { type BrowserContext, expect, type Page } from '@playwright/test'

/**
 * A microphone and a voice without a real device. No browser of the tests has a loudspeaker or a
 * person, so both are made up on the page: the microphone gives sound files that one of our own
 * voices spoke, and the voice of the device only needs some time.
 */
export type Sound = 'first' | 'two' | 'interviewer'

const bytes = (name: Sound) => readFileSync(join(import.meta.dirname, `sounds/${name}.wav`))
const file = (name: Sound) => bytes(name).toString('base64')

declare global {
  interface Window {
    dvara: {
      /** Everything that the voice said. */
      said: string[]
      /** Plays a sound into the microphone. It ends with the sound. */
      hear: (sound: string) => Promise<void>
      pullOut: () => void
      refuse: string
      /** This sound reaches the microphone while the interviewer speaks. */
      echo: string
      /** How long the interviewer speaks, in milliseconds. */
      speech: number
    }
  }
}

export async function makeUpSound(context: BrowserContext, { echo = '', speech = 300 } = {}) {
  await context.addInitScript(
    ([echo, speech]) => {
      let sound: AudioContext
      let microphone: MediaStreamAudioDestinationNode
      let silence: ConstantSourceNode
      const dvara: Window['dvara'] = {
        said: [],
        refuse: '',
        echo,
        speech,
        async hear(base64) {
          const bytes = Uint8Array.from(atob(base64), (letter) => letter.charCodeAt(0))
          const source = new AudioBufferSourceNode(sound, {
            buffer: await sound.decodeAudioData(bytes.buffer),
          })
          source.connect(microphone)
          source.start()
          await new Promise((resolve) => {
            source.onended = resolve
          })
        },
        pullOut() {
          for (const track of microphone.stream.getTracks()) track.dispatchEvent(new Event('ended'))
        },
      }
      window.dvara = dvara

      MediaDevices.prototype.getUserMedia = async () => {
        if (dvara.refuse) throw new DOMException('made up', dvara.refuse)
        sound = new AudioContext()
        microphone = sound.createMediaStreamDestination()
        // A stream without any source is no sound at all in some browsers.
        silence = new ConstantSourceNode(sound, { offset: 0 })
        silence.connect(microphone)
        silence.start()
        void sound.resume()
        return microphone.stream
      }

      class Words extends EventTarget {
        onend: (() => void) | null = null
        text: string
        constructor(text: string) {
          super()
          this.text = text
        }
      }
      let speaking: ReturnType<typeof setTimeout>
      const speechSynthesis = {
        getVoices: () => [{ localService: true, lang: 'en-US', default: true, name: 'Made up' }],
        addEventListener() {},
        removeEventListener() {},
        cancel: () => clearTimeout(speaking),
        speak(words: Words) {
          if (!words.text) return
          dvara.said.push(words.text)
          if (dvara.echo) void dvara.hear(dvara.echo)
          speaking = setTimeout(() => words.onend?.(), dvara.speech)
        },
      }
      const madeUp = { speechSynthesis, SpeechSynthesisUtterance: Words }
      for (const [name, value] of Object.entries(madeUp)) {
        Object.defineProperty(window, name, { value, configurable: true })
      }
      // Firefox speaks in a hidden frame.
      Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', { get: () => window })
    },
    [echo && file(echo as Sound), speech] as const,
  )
}

/** The person says something. It ends with the last word. */
export const hear = (page: Page, sound: Sound) =>
  page.evaluate((data) => window.dvara.hear(data), file(sound))

/** A spoken piece of the first question, past the page. */
export async function sendPiece(context: BrowserContext, interview: string, number: number) {
  const cookie = (await context.cookies()).find(({ name }) => name.endsWith('csrftoken'))
  const path = `/api/interviews/${interview}/speech?turn=1&number=${number}`
  const headers = { 'X-CSRFToken': cookie?.value ?? '', 'Content-Type': 'audio/wav' }
  const answer = await context.request.post(path, { headers, data: bytes('two') })
  expect(answer.status()).toBe(200)
}
