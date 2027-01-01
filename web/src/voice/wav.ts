export const WAV_RATE = 16_000

/** What the listener needs: 16 kHz, one channel, 16 bit. */
export async function toWav(samples: Float32Array, rate: number): Promise<Blob> {
  const length = Math.max(1, Math.floor((samples.length * WAV_RATE) / rate))
  // The browser changes the rate itself, with a good filter and not on the thread of the page.
  const context = new OfflineAudioContext(1, length, WAV_RATE)
  const buffer = context.createBuffer(1, samples.length, rate)
  buffer.getChannelData(0).set(samples)
  const source = new AudioBufferSourceNode(context, { buffer })
  source.connect(context.destination)
  source.start()
  return wavOf((await context.startRendering()).getChannelData(0))
}

export function wavOf(samples: Float32Array): Blob {
  const data = new DataView(new ArrayBuffer(44 + samples.length * 2))
  const text = (at: number, letters: string) => {
    for (let i = 0; i < letters.length; i++) data.setUint8(at + i, letters.charCodeAt(i))
  }
  text(0, 'RIFF')
  data.setUint32(4, 36 + samples.length * 2, true)
  text(8, 'WAVEfmt ')
  data.setUint32(16, 16, true)
  data.setUint16(20, 1, true) // plain samples
  data.setUint16(22, 1, true) // one channel
  data.setUint32(24, WAV_RATE, true)
  data.setUint32(28, WAV_RATE * 2, true)
  data.setUint16(32, 2, true)
  data.setUint16(34, 16, true)
  text(36, 'data')
  data.setUint32(40, samples.length * 2, true)
  samples.forEach((sample, place) => {
    const value = Math.max(-1, Math.min(1, sample))
    data.setInt16(44 + place * 2, Math.round(value * 32767), true)
  })
  return new Blob([data.buffer], { type: 'audio/wav' })
}
