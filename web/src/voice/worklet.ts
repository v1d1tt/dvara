import { type Cut, Cutter } from './cutter'

// The audio thread of the browser. TypeScript has no types for it.
declare const sampleRate: number
declare const registerProcessor: (name: string, kind: unknown) => void
declare class AudioWorkletProcessor {
  port: MessagePort
}

/** `hear`: the sound counts from now on. `deaf`: give what is there, say `flushed`, and throw away
 * all that comes later. */
export type ToWorklet = 'hear' | 'deaf'
export type FromWorklet = Cut | { type: 'flushed' }

class Ear extends AudioWorkletProcessor {
  #hears = false
  #cutter = new Cutter(sampleRate, (cut) => this.#tell(cut))

  constructor() {
    super()
    this.port.onmessage = ({ data }: MessageEvent<ToWorklet>) => {
      this.#cutter.flush()
      this.#hears = data === 'hear'
      if (!this.#hears) this.#tell({ type: 'flushed' })
    }
  }

  #tell(message: FromWorklet) {
    // Only the level goes out while nobody listens, so that the person can try the microphone.
    if (this.#hears || message.type === 'level' || message.type === 'flushed') {
      this.port.postMessage(message)
    }
  }

  process([input]: Float32Array[][]) {
    // A second channel holds the same voice.
    if (input?.[0]) this.#cutter.push(input[0])
    return true
  }
}

registerProcessor('ear', Ear)
