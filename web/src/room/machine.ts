import { type ActorRefFrom, assign, fromPromise, type SnapshotFrom, setup } from 'xstate'
import { Problem } from '../api/client'
import { type Answer, type Interview, type Result, type Step, take } from './calls'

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
}

type Event =
  | { type: 'START' | 'TRY_AGAIN' | 'END' }
  | { type: 'ANSWER'; body: Answer }
  | { type: 'HINT'; turn: number }
  | { type: 'PAY'; own: boolean }

/** How long the page waits before it asks if the interviewer is ready. */
const LOOK_AGAIN_MS = 2000

/** The server answered and refused. In all other cases it is not reachable or broken. */
const isOurs = (error: unknown) => error instanceof Problem && error.status < 500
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

/**
 * The room. Each call gives the whole interview, and `sorting` chooses the state from it.
 * So a refresh, a second window and a lost connection all end in the right state.
 */
export const room = setup({
  types: {} as { context: Context; events: Event; input: { id: string } },
  actors: {
    call: fromPromise<Result, { id: string; step: Step }>(({ input, signal }) =>
      take(input.id, input.step, signal),
    ),
  },
  actions: {
    look: assign({ step: { do: 'look' } }),
    hear: assign(({ context }, { interview, fits }: Result) => ({
      interview,
      heardAt: Date.now(),
      error: null,
      wentOn: context.step.do === 'answer' && !fits,
      isSaved: context.step.do === 'answer' && fits,
    })),
    refuse: assign((_, { error }: { error: unknown }) => ({ error })),
  },
  guards: {
    isFinished: ({ context }) => context.interview?.state === 'finishing',
    isReady: ({ context }) => context.interview?.state === 'ready',
    isListening: ({ context }) => context.interview?.state === 'listening',
    canGoOn: ({ context }) => context.interview?.can_go_on === true,
  },
  delays: { lookAgain: LOOK_AGAIN_MS },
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
  }),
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
        { guard: 'isReady', target: 'ready' },
        { guard: 'isListening', target: 'listening' },
        { guard: 'canGoOn', target: 'failed' },
        { target: 'thinking' },
      ],
    },
    ready: {
      on: {
        START: { target: 'sending', actions: assign({ step: { do: 'start' } }) },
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
      },
    },
    /** The server works on an answer, and no call of this page waits for it. */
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
})

export type RoomNow = SnapshotFrom<typeof room>
export type SendToRoom = ActorRefFrom<typeof room>['send']
