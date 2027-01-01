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
    invite_unknown: 'This link does not work. Ask the owner of the team for a new one.',
    invite_used: 'Somebody has already used this link. Ask the owner of the team for a new one.',
    invite_ended: 'This link has ended. A link works for 7 days. Ask for a new one.',
  }),
)

export function wordsFor(error: unknown): string {
  if (!(error instanceof Problem)) return 'No answer. Check your connection and try again.'
  return words.get(error.code) ?? 'This did not work. Try again in a minute.'
}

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
