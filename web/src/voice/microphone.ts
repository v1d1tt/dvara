import { levelOf, meters } from './meter'
import { toWav } from './wav'
import type { FromWorklet, ToWorklet } from './worklet'
import worklet from './worklet?worker&url'

/** Why there is no microphone. The page has a sentence with help for each. */
export type Trouble = 'refused' | 'missing' | 'busy' | 'lost' | 'other_tab' | 'broken'

export class NoMicrophone extends Error {
  constructor(readonly trouble: Trouble) {
    super(trouble)
  }
}

const TROUBLES: Record<string, Trouble> = {
  NotAllowedError: 'refused',
  SecurityError: 'refused',
  NotFoundError: 'missing',
  OverconstrainedError: 'missing',
  NotReadableError: 'busy',
  AbortError: 'busy',
}

export type Heard =
  | { type: 'SPEECH' | 'PAUSE' | 'FLUSHED' }
  | { type: 'PIECE'; wav: Blob }
  | { type: 'MICROPHONE_LOST'; trouble: Trouble }

const LOCK = 'dvara-microphone'

/** The open microphone. It stays open for the whole interview: a phone changes its loudspeaker
 * when the microphone closes. */
export class Microphone {
  #stream: MediaStream
  #context: AudioContext
  #node: AudioWorkletNode
  #free: () => void = () => {}
  /** The pieces in order, also when one needs longer to become a WAV. */
  #work: Promise<void> = Promise.resolve()
  tell: (heard: Heard) => void = () => {}

  /** Call it after a click: some browsers ask the person, and need the click for the sound. */
  static async open(device: string, signal: AbortSignal): Promise<Microphone> {
    if (!navigator.mediaDevices?.getUserMedia) throw new NoMicrophone('missing')
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          ...(device && { deviceId: { exact: device } }),
        },
      })
    } catch (error) {
      // The chosen device is not there any more. The normal one is better than none.
      if (device && error instanceof Error && error.name === 'OverconstrainedError') {
        return Microphone.open('', signal)
      }
      throw new NoMicrophone(TROUBLES[error instanceof Error ? error.name : ''] ?? 'broken')
    }
    const context = new AudioContext()
    try {
      await context.audioWorklet.addModule(worklet)
      if (signal.aborted) throw new NoMicrophone('broken')
      return new Microphone(stream, context)
    } catch {
      for (const track of stream.getTracks()) track.stop()
      void context.close()
      throw new NoMicrophone('broken')
    }
  }

  private constructor(stream: MediaStream, context: AudioContext) {
    this.#stream = stream
    this.#context = context
    this.#node = new AudioWorkletNode(context, 'ear', { numberOfOutputs: 0 })
    this.#node.port.onmessage = ({ data }: MessageEvent<FromWorklet>) => this.#hear(data)
    context.createMediaStreamSource(stream).connect(this.#node)
    void context.resume()
    // An iPhone stops the sound during a call, or while another app is open.
    context.onstatechange = () => {
      if (context.state !== 'running' && context.state !== 'closed') void context.resume()
    }
    for (const track of stream.getTracks()) {
      track.onended = () => this.#lose('lost')
    }
    this.#takeLock()
  }

  /** Only one tab listens. Two would hear the same words, so the newest one takes over. */
  #takeLock() {
    const held = new Promise<void>((resolve) => {
      this.#free = resolve
    })
    navigator.locks?.request(LOCK, { steal: true }, () => held).catch(() => this.#lose('other_tab'))
  }

  /** The last words before it happened still count. */
  #lose(trouble: Trouble) {
    this.send('deaf')
    setTimeout(() => this.tell({ type: 'MICROPHONE_LOST', trouble }), 300)
  }

  #hear(message: FromWorklet) {
    switch (message.type) {
      case 'level':
        return meters.person.show(levelOf(message.decibel))
      case 'speech':
        return this.tell({ type: 'SPEECH' })
      case 'pause':
        return this.tell({ type: 'PAUSE' })
      case 'flushed':
        this.#work = this.#work.then(() => this.tell({ type: 'FLUSHED' }))
        return
      case 'piece': {
        const wav = toWav(message.samples, this.#context.sampleRate)
        this.#work = this.#work.then(async () => this.tell({ type: 'PIECE', wav: await wav }))
      }
    }
  }

  /** The ID of the device that listens now. */
  get device(): string {
    return this.#stream.getAudioTracks()[0]?.getSettings().deviceId ?? ''
  }

  send(message: ToWorklet) {
    this.#node.port.postMessage(message)
  }

  close() {
    this.tell = () => {}
    this.#free()
    for (const track of this.#stream.getTracks()) track.stop()
    void this.#context.close()
    meters.person.show(0)
  }
}

export async function devices(): Promise<MediaDeviceInfo[]> {
  const all = (await navigator.mediaDevices?.enumerateDevices()) ?? []
  // Without a permission, the browser gives devices without a name.
  return all.filter(({ kind, label }) => kind === 'audioinput' && label)
}
