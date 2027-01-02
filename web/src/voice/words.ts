import type { Trouble } from '../room/machine'

/** What happened to the microphone and what to do. */
export const troubles: Record<Trouble, string> = {
  refused:
    'The browser does not allow the microphone. Click the sign next to the address of this page, allow the microphone, and try again.',
  missing: 'There is no microphone. Connect one and try again.',
  busy: 'Another program uses the microphone. Close it and try again.',
  lost: 'The microphone is gone. Your words until then are safe. Connect it again, or type.',
  other_tab: 'You speak in another tab now. Your words are safe.',
  broken:
    'The microphone does not work in this browser. Type your answers, or try another browser.',
  listener: 'The listener does not answer, so your speech gets no text. Type your answer.',
  no_units:
    'The free units of today do not reach for more speech. Type your answer. It costs much less.',
  full: 'The microphone takes no more speech here. Type the rest.',
}
