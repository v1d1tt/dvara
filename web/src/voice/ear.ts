import { fromCallback } from 'xstate'
import { api, problemOf } from '../api/client'
import { type Heard, Microphone, NoMicrophone, type Trouble } from './microphone'
import { type FromOutbox, type NoWords, Outbox, type Reply } from './outbox'

/** The microphone and the way of the pieces to the server, as actors for the machine of the room. */

/** With `hear` comes the number of the turn that the words answer. */
export type ToEar = { type: 'EAR'; now: 'hear'; turn: number } | { type: 'EAR'; now: 'deaf' }
export type FromEar =
  | { type: 'MICROPHONE_OPEN'; device: string }
  | Exclude<Heard, { type: 'PIECE' }>
  | { type: 'PIECE'; turn: number; wav: Blob }

export const ear = fromCallback<ToEar, { device: string }, FromEar>(
  ({ input, sendBack, receive }) => {
    const closed = new AbortController()
    let microphone: Microphone | undefined
    let turn = 0
    Microphone.open(input.device, closed.signal).then(
      (open) => {
        if (closed.signal.aborted) return open.close()
        microphone = open
        open.tell = (heard) => sendBack(heard.type === 'PIECE' ? { ...heard, turn } : heard)
        sendBack({ type: 'MICROPHONE_OPEN', device: open.device })
      },
      (error: unknown) => {
        const trouble: Trouble = error instanceof NoMicrophone ? error.trouble : 'broken'
        sendBack({ type: 'MICROPHONE_LOST', trouble })
      },
    )
    receive((message) => {
      if (message.now === 'hear') turn = message.turn
      microphone?.send(message.now)
    })
    return () => {
      closed.abort()
      microphone?.close()
    }
  },
)

export type ToOutbox = { type: 'SEND_PIECE'; turn: number; number: number; wav: Blob }

export const outbox = fromCallback<ToOutbox, { id: string }, FromOutbox>(
  ({ input, sendBack, receive }) => {
    const box = new Outbox((...piece) => post(input.id, ...piece), sendBack)
    receive(({ turn, number, wav }) => void box.add(turn, number, wav))
    return () => box.close()
  },
)

const noWords: Record<string, NoWords> = {
  speech_full: 'full',
  voice_pot_empty: 'no_units',
  pot_empty: 'no_units',
}

async function post(
  interview: string,
  turn: number,
  number: number,
  wav: Blob,
  signal: AbortSignal,
): Promise<Reply> {
  try {
    const { data, error, response } = await api.POST('/api/interviews/{interview}/speech', {
      params: { path: { interview }, query: { turn, number } },
      body: wav as unknown as string, // The types of the API know no sound.
      bodySerializer: (body) => body,
      headers: { 'Content-Type': 'audio/wav' },
      signal,
    })
    if (data) return { is: 'text', text: data.text ?? '' }
    // 401: another browser of the candidate has the interview now. The next look says so.
    if (response.status === 409 || response.status === 401) return { is: 'late' }
    return { is: noWords[problemOf(response.status, error).code] ?? 'lost' }
  } catch {
    return { is: 'lost' }
  }
}
