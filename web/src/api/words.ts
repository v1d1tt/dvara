import { timeOf } from '../ui/clock'
import { Problem } from './client'

/** One sentence or two for each code of the server: what happened and what to do. */
export const words = new Map(
  Object.entries({
    sign_in: 'You are signed out. Reload the page and sign in again.',
    input: 'The server did not accept this text. Change it and try again.',
    csrf: 'This page is too old. Reload it and try again.',
    finish_first: 'Finish your first sign-in first.',
    try_again: 'Something changed at the same moment. Reload the page and try again.',
    not_found: 'This is not there any more. Reload the page.',
    owner_only: 'Only the owner of the team can do this. Reload the page to see who it is.',
    owns_a_team: 'You still own a team. Make another member the owner, or delete the team.',
    owner_stays: 'The owner cannot leave. Make another member the owner first.',
    last_way: 'This is your only way to sign in. Add the other one first.',
    wrong_name: 'This is not the name of the team.',
    speech_full: 'The microphone takes no more speech here. Type the rest.',
    typing_only: 'This question takes only typed answers.',
    invite_unknown: 'This link does not work. Ask the owner of the team for a new one.',
    invite_used: 'Somebody has already used this link. Ask the owner of the team for a new one.',
    invite_ended: 'This link has ended. A link works for 7 days. Ask for a new one.',
    slow_down: 'These were too many calls in one minute.',
    limit_interview: 'You started your free interviews for today.',
    limit_drill: 'You started your free drills for today.',
    limit_trial: 'Your network had its free questions for today.',
    pot_empty: 'The free AI units of today are used up for everybody.',
    listener: 'The listener does not answer now. Type your answer.',
    too_large: 'This piece of sound is too long.',
    voice_pot_empty:
      'The free AI units of today do not reach for an interview by voice. You can type your answers.',
    no_own_account: 'No own account is connected. Connect one in the settings.',
  }),
)

export function wordsFor(error: unknown): string {
  if (!(error instanceof Problem)) return 'No answer. Check your connection and try again.'
  const sentence = words.get(error.code) ?? 'This did not work. Try again in a minute.'
  return error.seconds > 0 ? `${sentence} ${waitFor(error)}` : sentence
}

/** A short wait in seconds, and a long one as a time of day. */
function waitFor({ code, seconds }: Problem): string {
  if (code === 'slow_down') {
    return `Wait ${seconds} ${seconds === 1 ? 'second' : 'seconds'} and try again.`
  }
  return `New ones at ${timeOf(Date.now() + seconds * 1000)}.`
}

/** No free units are left, for this person or for all. Only time or another payer helps. */
export const hasNoUnits = (error: unknown) =>
  error instanceof Problem &&
  ['limit_interview', 'pot_empty', 'voice_pot_empty'].includes(error.code)

/** What the sign-in says when it comes back without success (`?error=...`). */
export const signInWords = new Map(
  Object.entries({
    cancelled: 'You stopped the sign-in. Nothing was saved.',
    not_ready: 'This way to sign in is not ready yet.',
    signed_out: 'You are signed out. Sign in and try again.',
    finish_first: 'Finish your first sign-in first.',
    no_email_github:
      'GitHub gave us no confirmed email address. Open the email settings of GitHub, confirm an address and try again.',
    no_email_google:
      'Google gave us no confirmed email address. Confirm the address of your Google account and try again.',
    email_taken_github:
      'There is already an account with this email. Sign in with GitHub. You can add Google in the settings then.',
    email_taken_google:
      'There is already an account with this email. Sign in with Google. You can add GitHub in the settings then.',
    email_taken:
      'There is already an account with this email. Sign in the way you did the first time.',
    one_for_each_way: 'You can add one account from each side. Remove the old one first.',
    connected_other: 'This account already belongs to another person in Dvara.',
  }),
)

export const signInProblem = (code: string): string =>
  signInWords.get(code) ?? 'The sign-in did not work. Try again.'
