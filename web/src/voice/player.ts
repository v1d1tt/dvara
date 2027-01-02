import { decibelOf, levelOf, meters } from './meter'

/** The model gives this many samples a second. */
const SAMPLE_RATE = 24_000

/** Plays the sound of the voice piece by piece, without a gap between two pieces. */

let context: AudioContext | undefined

/** Call it inside a click. A browser, above all Safari, allows sound only after one. */
export function openSound(): void {
  context ??= new AudioContext({ sampleRate: SAMPLE_RATE })
  void context.resume()
}

/** Resolves after the last sound, or at once when the signal stops it. */
export async function play(sound: AsyncIterable<Float32Array>, signal: AbortSignal) {
  if (!context) return
  const now = context
  const output = new AnalyserNode(now, { fftSize: 1024 })
  output.connect(now.destination)
  const playing = new Set<AudioBufferSourceNode>()
  const stop = () => {
    for (const source of playing) source.stop()
  }
  signal.addEventListener('abort', stop)

  const samples = new Float32Array(output.fftSize)
  const meter = setInterval(() => {
    output.getFloatTimeDomainData(samples)
    meters.interviewer.show(levelOf(decibelOf(samples)))
  }, 50)

  try {
    let end = 0
    for await (const samples of sound) {
      if (signal.aborted) return
      const buffer = now.createBuffer(1, samples.length, SAMPLE_RATE)
      buffer.getChannelData(0).set(samples)
      const source = new AudioBufferSourceNode(now, { buffer })
      source.connect(output)
      end = Math.max(end, now.currentTime + 0.05)
      source.start(end)
      end += buffer.duration
      playing.add(source)
      source.onended = () => playing.delete(source)
    }
    // A loudspeaker without a cable plays later than the clock of the browser says.
    const left = end - now.currentTime + (now.outputLatency || 0)
    if (!signal.aborted && left > 0) await pause(left * 1000, signal)
  } finally {
    signal.removeEventListener('abort', stop)
    clearInterval(meter)
    meters.interviewer.show(0)
    stop()
    output.disconnect()
  }
}

export function pause(milliseconds: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve()
    const end = () => {
      clearTimeout(timer)
      signal.removeEventListener('abort', end)
      resolve()
    }
    const timer = setTimeout(end, milliseconds)
    signal.addEventListener('abort', end)
  })
}
