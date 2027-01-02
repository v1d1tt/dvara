type Listener = (level: number) => void

/** How loud it is now, from 0 to 1, many times a second. It goes past React, because a new
 * picture of the whole room for each value would be far too much work. */
class Meter {
  #listeners = new Set<Listener>()

  show(level: number) {
    for (const listener of this.#listeners) listener(level)
  }

  listen(listener: Listener): () => void {
    this.#listeners.add(listener)
    return () => {
      this.#listeners.delete(listener)
      listener(0)
    }
  }
}

/** The microphone, and the voice of the interviewer. */
export const meters = { person: new Meter(), interviewer: new Meter() }

/** Quiet speech has about -50 dB, loud speech -15 dB. */
export const levelOf = (decibel: number) => Math.min(1, Math.max(0, (decibel + 55) / 40))

export function decibelOf(samples: Float32Array): number {
  let sum = 0
  for (const sample of samples) sum += sample * sample
  return 10 * Math.log10(sum / samples.length + 1e-10)
}
