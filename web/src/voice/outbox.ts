import { numbers } from './numbers'
import { pause } from './player'

/** The server takes no more sound: the answer or the interview is too long for the microphone, or the free units of
 * today are used up. */
export type NoWords = 'full' | 'no_units'

/** What the server said to one piece. */
export type Reply =
  | { is: 'text'; text: string }
  /** No answer, or the listener is down. It can work again in a moment. */
  | { is: 'lost' }
  /** The interview went on without this piece. */
  | { is: 'late' }
  | { is: NoWords }

export type FromOutbox =
  /** They come in the order of their numbers, whatever the order of the answers was. */
  | { type: 'TEXT'; turn: number; number: number; text: string }
  | { type: 'LOST'; turn: number; number: number; why?: NoWords }
  | { type: 'LATE' }

type Send = (turn: number, number: number, wav: Blob, signal: AbortSignal) => Promise<Reply>

/** Sends the pieces of one turn, again when one gets lost, and gives their texts in order. */
export class Outbox {
  #stop = new AbortController()
  #turn = 0
  #next = 0
  #done = new Map<number, Reply>()

  constructor(
    private send: Send,
    private tell: (message: FromOutbox) => void,
  ) {}

  async add(turn: number, number: number, wav: Blob) {
    if (turn !== this.#turn) {
      this.close()
      this.#stop = new AbortController()
      this.#turn = turn
      this.#next = number
      this.#done.clear()
    }
    const { signal } = this.#stop
    const reply = await this.#sendUntilItArrives(turn, number, wav, signal)
    if (signal.aborted) return
    if (reply.is === 'late') return this.tell({ type: 'LATE' })
    this.#done.set(number, reply)
    this.#giveInOrder()
  }

  close() {
    this.#stop.abort()
  }

  async #sendUntilItArrives(turn: number, number: number, wav: Blob, signal: AbortSignal) {
    let reply = await this.send(turn, number, wav, signal)
    for (const seconds of numbers.sendAgain) {
      if (reply.is !== 'lost' || signal.aborted) break
      await pause(seconds * 1000, signal)
      reply = await this.send(turn, number, wav, signal)
    }
    return reply
  }

  #giveInOrder() {
    for (;;) {
      const reply = this.#done.get(this.#next)
      if (!reply) return
      const which = { turn: this.#turn, number: this.#next }
      this.#done.delete(this.#next++)
      if (reply.is === 'text') this.tell({ type: 'TEXT', ...which, text: reply.text })
      else if (reply.is === 'full' || reply.is === 'no_units')
        this.tell({ type: 'LOST', ...which, why: reply.is })
      else this.tell({ type: 'LOST', ...which })
    }
  }
}
