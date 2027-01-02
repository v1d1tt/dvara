import { meters } from './meter'
import { pause } from './player'

/** The own voice of the computer or phone. It speaks when our voices cannot, or when the person
 * chooses it. Only voices that work on the device: others send the text to a service. */
async function find(): Promise<SpeechSynthesisVoice | undefined> {
  if (typeof speechSynthesis === 'undefined') return
  const english = () =>
    speechSynthesis
      .getVoices()
      .filter(({ localService, lang }) => localService && /^en\b/i.test(lang))
  if (english().length === 0) {
    // Some browsers give the list only after a moment.
    const signal = AbortSignal.timeout(1000)
    await new Promise((resolve) => {
      signal.addEventListener('abort', resolve)
      speechSynthesis.addEventListener('voiceschanged', resolve, { signal })
    })
  }
  const voices = english()
  return voices.find((voice) => voice.default) ?? voices[0]
}

let voice: Promise<SpeechSynthesisVoice | undefined> | undefined
export const deviceVoice = () => {
  voice ??= find()
  return voice
}

/** Call it inside a click. An iPhone speaks only after that. */
export function openDeviceVoice() {
  if (typeof speechSynthesis !== 'undefined') {
    speechSynthesis.speak(new SpeechSynthesisUtterance(''))
  }
}

/** After a stop, Firefox stays silent until the page loads again. A new hidden frame speaks. The
 * others use the page itself: an iPhone lets a new frame speak only after a click. */
const NEEDS_FRAME = /Firefox\//.test(navigator.userAgent)

export async function speakWithDevice(sentences: string[], signal: AbortSignal): Promise<void> {
  const voice = await deviceVoice()
  if (!voice || signal.aborted) return
  const frame = NEEDS_FRAME ? document.createElement('iframe') : null
  if (frame) {
    frame.hidden = true
    document.body.append(frame)
  }
  const speaker = (frame?.contentWindow ?? window) as Window & typeof globalThis
  // The browser does not tell how loud this voice is.
  meters.interviewer.show(0.5)
  try {
    for (const sentence of sentences) {
      if (signal.aborted) return
      const words = new speaker.SpeechSynthesisUtterance(sentence)
      words.voice = voice
      words.lang = voice.lang
      const ended = new Promise((resolve) => {
        words.onend = resolve
        words.onerror = resolve
      })
      speaker.speechSynthesis.speak(words)
      // Some voices never say that they ended. Slow speech needs about 0.1 s for a letter.
      await Promise.race([ended, pause(4000 + sentence.length * 120, signal)])
    }
  } finally {
    speaker.speechSynthesis.cancel()
    frame?.remove()
    meters.interviewer.show(0)
  }
}
