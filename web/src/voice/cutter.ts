import { decibelOf } from './meter'
import { numbers } from './numbers'

export type Cut =
  /** How loud the last moment was, in decibel. */
  | { type: 'level'; decibel: number }
  /** The person began to speak, or stopped for a moment. */
  | { type: 'speech' }
  | { type: 'pause' }
  | { type: 'piece'; samples: Float32Array }

const FRAME = 0.02 // seconds
const frames = (seconds: number) => Math.round(seconds / FRAME)

/** Speech is this much louder than the room. To go on, it may be a little quieter. */
const LOUDER = 11
const STILL_LOUDER = 7
/** A click of the keyboard is shorter than the shortest word. */
const WORD_BEGINS = frames(0.1)
const SHORTEST_WORD = frames(0.2)
/** The room is never quieter or louder than this, in decibel. */
const QUIET_ROOM = -65
const LOUD_ROOM = -38
/** Between two words, people are quiet for a moment. So the quietest moment of the last seconds
 * is the noise of the room. */
const REMEMBER = frames(2.5)

type Frame = { samples: Float32Array; decibel: number }

/** Cuts speech into pieces at its pauses. It runs in the audio thread, next to the microphone. */
export class Cutter {
  #frame: Float32Array
  #filled = 0
  #kept: Frame[] = []
  #isSpeaking = false
  /** Loud frames in a row, before the speech began. */
  #loud = 0
  /** The places of the first and the last loud frame in `#kept`. Null: no speech in there. */
  #first: number | null = null
  #last = 0
  #quietest = [0, 0]
  #age = 0

  constructor(
    rate: number,
    private tell: (cut: Cut) => void,
  ) {
    this.#frame = new Float32Array(Math.round(rate * FRAME))
  }

  push(samples: Float32Array) {
    for (let from = 0; from < samples.length; ) {
      const part = samples.subarray(from, from + this.#frame.length - this.#filled)
      this.#frame.set(part, this.#filled)
      this.#filled += part.length
      from += part.length
      if (this.#filled < this.#frame.length) return
      this.#hear({ samples: this.#frame.slice(), decibel: decibelOf(this.#frame) })
      this.#filled = 0
    }
  }

  /** Gives what is there, also when it is short. The next sound starts a new piece. */
  flush() {
    if (this.#first !== null) this.#give(this.#kept.length)
    this.#kept = []
    this.#first = null
    this.#loud = 0
    this.#isSpeaking = false
  }

  #hear(frame: Frame) {
    const room = this.#room(frame.decibel)
    const isLoud = frame.decibel > room + (this.#isSpeaking ? STILL_LOUDER : LOUDER)
    this.tell({ type: 'level', decibel: frame.decibel })
    this.#kept.push(frame)
    if (this.#isSpeaking) this.#goOn(isLoud)
    else this.#wait(isLoud)
    if (this.#kept.length >= frames(numbers.longestPiece)) this.#cutInSpeech()
  }

  #room(decibel: number): number {
    if (this.#age++ % REMEMBER === 0) this.#quietest = [this.#quietest[1] ?? 0, 0]
    this.#quietest[1] = Math.min(this.#quietest[1] ?? 0, decibel)
    return Math.min(LOUD_ROOM, Math.max(QUIET_ROOM, Math.min(...this.#quietest)))
  }

  #wait(isLoud: boolean) {
    this.#loud = isLoud ? this.#loud + 1 : 0
    if (this.#loud >= WORD_BEGINS) {
      this.#isSpeaking = true
      this.#last = this.#kept.length - 1
      this.#first ??= this.#kept.length - this.#loud
      this.tell({ type: 'speech' })
    } else if (this.#first === null) {
      this.#kept = this.#kept.slice(-frames(numbers.around) - this.#loud)
    } else if (this.#kept.length - this.#last > frames(numbers.shortWaits)) {
      this.flush()
    }
  }

  #goOn(isLoud: boolean) {
    if (isLoud) this.#last = this.#kept.length - 1
    if (this.#kept.length - 1 - this.#last < frames(numbers.pause)) return
    this.#isSpeaking = false
    this.#loud = 0
    this.tell({ type: 'pause' })
    if (this.#last - (this.#first ?? 0) >= frames(numbers.shortPiece)) this.flush()
  }

  /** The piece is full. The quietest moment of its last seconds lies between two words. */
  #cutInSpeech() {
    const from = this.#kept.length - frames(3)
    let place = this.#kept.length - 1
    for (let i = place; i >= from; i--) {
      if ((this.#kept[i]?.decibel ?? 0) < (this.#kept[place]?.decibel ?? 0)) place = i
    }
    this.#give(place)
    this.#kept = this.#kept.slice(place)
    this.#first = 0
    this.#last = Math.max(0, this.#last - place)
  }

  #give(until: number) {
    const first = this.#first ?? 0
    if (this.#last - first < SHORTEST_WORD) return
    const around = frames(numbers.around)
    const piece = this.#kept.slice(
      Math.max(0, first - around),
      Math.min(until, this.#last + 1 + around),
    )
    const size = this.#frame.length
    const samples = new Float32Array(piece.length * size)
    piece.forEach((frame, place) => {
      samples.set(frame.samples, place * size)
    })
    this.tell({ type: 'piece', samples })
  }
}
