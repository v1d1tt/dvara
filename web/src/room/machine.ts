import {
  type ActorRefFrom,
  and,
  assign,
  fromPromise,
  not,
  or,
  raise,
  type SnapshotFrom,
  sendTo,
  setup,
  stateIn,
} from 'xstate'
import { Problem } from '../api/client'
import { ear, type FromEar, outbox } from '../voice/ear'
import type { Trouble as MicrophoneTrouble } from '../voice/microphone'
import { numbers } from '../voice/numbers'
import type { FromOutbox, NoWords } from '../voice/outbox'
import { speak, type VoiceName } from '../voice/speaker'
import { type Answer, type Interview, isOver, type Result, type Step, take } from './calls'
import { type Piece, put, wordsToSay } from './speech'

/** Why the interview does not go on by voice. */
export type Trouble = MicrophoneTrouble | 'listener' | NoWords

/** How the person wants to speak and hear. */
export type Choice = { voice: VoiceName; onlyIEnd: boolean; device: string }

type Context = {
  id: string
  /** What the server said last. It is the truth, the machine only follows it. */
  interview: Interview | null
  /** When it said that, for the clock. */
  heardAt: number
  step: Step
  /** The last answer changed nothing, because the interview went on in another window. */
  wentOn: boolean
  /** The last answer is saved on the server, so the draft can go away. */
  isSaved: boolean
  error: unknown

  choice: Choice
  trouble: Trouble | null
  /** What the interviewer said last, see `wordsToSay`. */
  spoken: string
  /** The spoken pieces of the open question. */
  turn: number
  pieces: Piece[]
  /** So many pieces in a row have no text. */
  lost: number
}

type Event =
  | { type: 'START'; voice: boolean }
  | { type: 'TRY_AGAIN' | 'END' | 'LOOK' }
  | { type: 'ANSWER'; body: Answer }
  | { type: 'HINT'; turn: number }
  | { type: 'PAY'; own: boolean }
  | { type: 'VOICE_ON' | 'CHOOSE'; choice: Partial<Choice> }
  | { type: 'VOICE_OFF' }
  /** The button or the space key: the answer is complete, or the interviewer can stop to speak. */
  | { type: 'DONE' }
  /** Any other key, a click, or a look at another tab: no countdown until the next word. */
  | { type: 'HOLD' }
  | { type: 'SEND_ANYWAY' | 'GO_ON' }
  | FromEar
  | FromOutbox

/** How long the page waits before it asks if the interviewer is ready. */
const LOOK_AGAIN_MS = 2000

/** The server answered and refused. In all other cases it is not reachable or broken. */
const isOurs = (error: unknown) =>
  error instanceof Problem && (error.status < 500 || error.code === 'questions_failed')
/** Too many calls: the same look works a minute later. */
const isTooFast = (error: unknown) => error instanceof Problem && error.status === 429

const HEARD = {
  type: 'hear',
  params: ({ event }: { event: { output: Result } }) => event.output,
} as const
const REFUSED = {
  type: 'refuse',
  params: ({ event }: { event: { error: unknown } }) => ({ error: event.error }),
} as const

const hasOpenPieces = ({ pieces }: Context) => pieces.some(({ text }) => text === null)

/**
 * The room has two regions. `interview` follows the server: each call gives the whole interview,
 * and `sorting` chooses the state from it. So a refresh, a second window and a lost connection all
 * end in the right state. `voice` follows `interview`: it speaks a new question and then listens.
 */
export const room = setup({
  types: {} as { context: Context; events: Event; input: { id: string } },
  actors: {
    call: fromPromise<Result, { id: string; step: Step }>(({ input, signal }) =>
      take(input.id, input.step, signal),
    ),
    mouth: fromPromise<void, { text: string; voice: VoiceName }>(({ input, signal }) =>
      speak(input.text, input.voice, signal),
    ),
    ear,
    outbox,
  },
  actions: {
    look: assign({ step: { do: 'look' } }),
    hear: assign(({ context }, { interview, fits }: Result) => {
      const open = interview.turns.at(-1)
      const turn = open?.number ?? 0
      const heard = open?.heard ?? []
      const known = turn === context.turn ? context.pieces : []
      // The server forgot a piece that it could not finish. Its number is free again.
      const isAlive = ({ number, text, isSentHere }: Piece) =>
        text !== null || isSentHere || heard.some((one) => one.number === number)
      return {
        interview,
        heardAt: Date.now(),
        error: null,
        wentOn: context.step.do === 'answer' && !fits,
        isSaved: context.step.do === 'answer' && fits,
        turn,
        pieces: put(known.filter(isAlive), heard),
      }
    }),
    refuse: assign((_, { error }: { error: unknown }) => ({ error })),
    choose: assign(({ context }, choice: Partial<Choice>) => ({
      choice: { ...context.choice, ...choice },
    })),
  },
  guards: {
    isFinished: ({ context }) => context.interview !== null && isOver(context.interview),
    /** The server writes the questions. Another call waits for them, or this page opened again. */
    isPreparing: ({ context }) => context.interview?.is_preparing === true,
    isReady: ({ context }) => context.interview?.state === 'ready',
    isListening: ({ context }) => context.interview?.state === 'listening',
    canGoOn: ({ context }) => context.interview?.can_go_on === true,
    /** The server still works on a piece that this page does not know, from before a refresh. */
    hasOldPieces: ({ context }) =>
      context.pieces.some(({ text, isSentHere }) => text === null && !isSentHere),
    isOver: or([stateIn({ interview: 'finished' }), stateIn({ interview: 'gone' })]),
    hasTrouble: ({ context }) => context.trouble !== null,
    isOfThisTurn: ({ context, event }) => event.type === 'PIECE' && event.turn === context.turn,
    /** After a skip or the end of the interview, the last words do not count. */
    isLeaving: and([
      stateIn({ interview: 'sending' }),
      ({ context }) => context.step.do === 'answer' || context.step.do === 'end',
    ]),
    isOpen: stateIn({ interview: 'listening' }),
    hasNews: ({ context }) => wordsToSay(context.interview, context.spoken) !== null,
    hasAllTexts: ({ context }) => !hasOpenPieces(context),
    canCount: ({ context }) =>
      !context.choice.onlyIEnd &&
      !hasOpenPieces(context) &&
      context.pieces.some(({ text }) => text),
  },
  delays: {
    lookAgain: LOOK_AGAIN_MS,
    deaf: numbers.deaf * 1000,
    // The ear needs a pause to know that the person is silent. It belongs to the silence.
    silence: (numbers.silence - numbers.pause) * 1000,
    countdown: numbers.countdown * 1000,
    waitForText: numbers.waitForText * 1000,
    lastCut: 1000,
  },
}).createMachine({
  id: 'room',
  context: ({ input }) => ({
    id: input.id,
    interview: null,
    heardAt: 0,
    step: { do: 'look' },
    wentOn: false,
    isSaved: false,
    error: null,
    choice: { voice: 'delia', onlyIEnd: false, device: '' },
    trouble: null,
    spoken: '',
    turn: 0,
    pieces: [],
    lost: 0,
  }),
  type: 'parallel',
  states: {
    interview: {
      initial: 'loading',
      states: {
        /** One call is on the way. `loading` only looks, `sending` changes something. */
        loading: {
          entry: 'look',
          invoke: {
            src: 'call',
            input: ({ context }) => ({ id: context.id, step: context.step }),
            onDone: {
              target: 'sorting',
              actions: HEARD,
            },
            onError: [
              {
                guard: ({ event }) => isOurs(event.error) && !isTooFast(event.error),
                target: 'gone',
                actions: REFUSED,
              },
              { target: 'offline', actions: REFUSED },
            ],
          },
        },
        sending: {
          entry: assign({ error: null, wentOn: false, isSaved: false }),
          invoke: {
            src: 'call',
            input: ({ context }) => ({ id: context.id, step: context.step }),
            onDone: {
              target: 'sorting',
              actions: HEARD,
            },
            onError: [
              {
                guard: ({ event }) => event.error instanceof Problem && event.error.status === 404,
                target: 'gone',
                actions: REFUSED,
              },
              // The server refused it, for example after a sign-out. The draft stays.
              { guard: ({ event }) => isOurs(event.error), target: 'sorting', actions: REFUSED },
              { target: 'offline', actions: REFUSED },
            ],
          },
        },
        sorting: {
          always: [
            { guard: 'isFinished', target: 'finished' },
            { guard: 'isPreparing', target: 'thinking' },
            { guard: 'isReady', target: 'ready' },
            { guard: 'isListening', target: 'listening' },
            { guard: 'canGoOn', target: 'failed' },
            { target: 'thinking' },
          ],
        },
        ready: {
          on: {
            START: {
              target: 'sending',
              actions: assign({ step: ({ event }) => ({ do: 'start', voice: event.voice }) }),
            },
            PAY: {
              target: 'sending',
              actions: assign({ step: ({ event }) => ({ do: 'pay', own: event.own }) }),
            },
          },
        },
        listening: {
          on: {
            ANSWER: {
              target: 'sending',
              actions: assign({ step: ({ event }) => ({ do: 'answer', body: event.body }) }),
            },
            HINT: {
              target: 'sending',
              actions: assign({ step: ({ event }) => ({ do: 'hint', turn: event.turn }) }),
            },
            PAY: {
              target: 'sending',
              actions: assign({ step: ({ event }) => ({ do: 'pay', own: event.own }) }),
            },
            END: { target: 'sending', actions: assign({ step: { do: 'end' } }) },
            LOOK: 'loading',
          },
          after: {
            lookAgain: {
              guard: 'hasOldPieces',
              target: 'loading',
            },
          },
        },
        /** The server works on an answer or on the questions, and no call of this page waits. */
        thinking: { after: { lookAgain: 'loading' } },
        /** The AI services did not answer. The answer of the person is saved. */
        failed: {
          on: {
            TRY_AGAIN: { target: 'sending', actions: assign({ step: { do: 'continue' } }) },
            PAY: {
              target: 'sending',
              actions: assign({ step: ({ event }) => ({ do: 'pay', own: event.own }) }),
            },
            END: { target: 'sending', actions: assign({ step: { do: 'end' } }) },
          },
        },
        /** Nobody knows if the last call arrived. So the page asks first and sends nothing twice. */
        offline: { on: { TRY_AGAIN: 'loading' } },
        finished: { type: 'final' },
        gone: { type: 'final' },
      },
    },

    voice: {
      initial: 'off',
      // It stays when the microphone is gone: the last pieces are still on their way.
      invoke: { id: 'outbox', src: 'outbox', input: ({ context }) => ({ id: context.id }) },
      on: {
        CHOOSE: { actions: { type: 'choose', params: ({ event }) => event.choice } },
        TEXT: {
          guard: ({ context, event }) => event.turn === context.turn,
          actions: assign({
            lost: 0,
            pieces: ({ context, event }) =>
              put(context.pieces, [{ number: event.number, text: event.text }]),
          }),
        },
        LOST: {
          guard: ({ context, event }) => event.turn === context.turn,
          actions: assign(({ context, event }) => {
            const lost = context.lost + 1
            const isDown = lost >= numbers.lostPieces
            return {
              lost,
              pieces: put(context.pieces, [{ number: event.number, text: '' }]),
              trouble: event.why ?? (isDown ? 'listener' : context.trouble),
            }
          }),
        },
        // The interview went on in another window.
        LATE: { actions: raise({ type: 'LOOK' }) },
      },
      states: {
        /** The person types. */
        off: {
          id: 'off',
          on: {
            VOICE_ON: {
              target: 'on',
              actions: [
                assign({ trouble: null, spoken: '', lost: 0 }),
                { type: 'choose', params: ({ event }) => event.choice },
                // Another window can have spoken pieces. The next one needs a free number.
                raise({ type: 'LOOK' }),
              ],
            },
          },
        },
        on: {
          invoke: {
            id: 'ear',
            src: 'ear',
            input: ({ context }) => ({ device: context.choice.device }),
          },
          initial: 'opening',
          on: {
            VOICE_ON: {
              target: 'on',
              reenter: true,
              actions: { type: 'choose', params: ({ event }) => event.choice },
            },
            VOICE_OFF: '.closing',
            MICROPHONE_LOST: { actions: assign({ trouble: ({ event }) => event.trouble }) },
            PIECE: {
              guard: and(['isOfThisTurn', not('isLeaving')]),
              actions: [
                assign({
                  pieces: ({ context }) =>
                    put(context.pieces, [
                      { number: nextNumber(context), text: null, isSentHere: true },
                    ]),
                }),
                sendTo('outbox', ({ context, event }) => ({
                  type: 'SEND_PIECE',
                  turn: context.turn,
                  number: nextNumber(context) - 1,
                  wav: event.wav,
                })),
              ],
            },
          },
          always: [
            { guard: 'isOver', target: 'off' },
            { guard: 'hasTrouble', target: 'off' },
          ],
          states: {
            /** The browser asks the person for the microphone. */
            opening: {
              on: {
                MICROPHONE_OPEN: {
                  target: 'waiting',
                  actions: { type: 'choose', params: ({ event }) => ({ device: event.device }) },
                },
              },
            },
            /** The interviewer reads, or the interview did not start yet. */
            waiting: {
              // Old pieces get their texts first. Else no answer would ever be complete.
              always: [
                { guard: and(['isOpen', not('hasOldPieces'), 'hasNews']), target: 'turn.speaking' },
                { guard: and(['isOpen', not('hasOldPieces')]), target: 'turn.settling' },
              ],
            },
            turn: {
              always: { guard: not('isOpen'), target: 'waiting' },
              initial: 'settling',
              states: {
                speaking: {
                  invoke: {
                    src: 'mouth',
                    input: ({ context }) => ({
                      text: wordsToSay(context.interview, context.spoken)?.text ?? '',
                      voice: context.choice.voice,
                    }),
                    onDone: 'settling',
                    onError: 'settling',
                  },
                  exit: assign({
                    spoken: ({ context }) =>
                      wordsToSay(context.interview, context.spoken)?.key ?? context.spoken,
                  }),
                  on: { DONE: 'settling' },
                },
                /** The last sound of the interviewer is still in the room. */
                settling: { after: { deaf: 'hearing' } },
                hearing: {
                  entry: sendTo('ear', ({ context }) => ({
                    type: 'EAR',
                    now: 'hear',
                    turn: context.turn,
                  })),
                  // So the ear gives the last piece.
                  exit: sendTo('ear', { type: 'EAR', now: 'deaf' }),
                  initial: 'open',
                  on: { SPEECH: '.open', DONE: 'finishing' },
                  states: {
                    /** The person speaks, or did not begin yet. */
                    open: { on: { PAUSE: 'quiet' } },
                    quiet: { after: { silence: 'silent' }, on: { HOLD: 'open' } },
                    /** Long enough for the countdown. It waits until the text is there. */
                    silent: {
                      always: { guard: 'canCount', target: 'countdown' },
                      on: { HOLD: 'open' },
                    },
                    countdown: {
                      after: { countdown: '#finishing' },
                      on: { HOLD: 'open' },
                    },
                  },
                },
                finishing: {
                  id: 'finishing',
                  initial: 'cutting',
                  states: {
                    cutting: {
                      on: { FLUSHED: 'waiting' },
                      after: { lastCut: 'waiting' },
                    },
                    waiting: {
                      always: { guard: 'hasAllTexts', target: 'complete' },
                      after: { waitForText: 'asking' },
                    },
                    /** One part has no text yet. The person decides. */
                    asking: {
                      always: { guard: 'hasAllTexts', target: 'complete' },
                      on: { SEND_ANYWAY: 'complete' },
                    },
                    /** The page has the text and sends it now. */
                    complete: {},
                  },
                  on: { GO_ON: 'settling' },
                },
              },
            },
            /** Back to the keyboard. The last words still count. */
            closing: {
              entry: sendTo('ear', { type: 'EAR', now: 'deaf' }),
              on: { FLUSHED: '#off' },
              after: { lastCut: '#off' },
            },
          },
        },
      },
    },
  },
})

const nextNumber = ({ pieces }: Context) => (pieces.at(-1)?.number ?? 0) + 1

export type RoomNow = SnapshotFrom<typeof room>
export type SendToRoom = ActorRefFrom<typeof room>['send']
