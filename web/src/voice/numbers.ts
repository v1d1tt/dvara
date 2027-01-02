/** All numbers of the voice in one place. Seconds, if the name says nothing else (ADR 0006). */
export const numbers = {
  /** A pause of this length ends a piece. */
  pause: 0.8,
  /** The longest piece. The server takes 21 s. */
  longestPiece: 20,
  /** This much before the first word belongs to the piece, and as much after the last one. */
  around: 0.3,
  /** A piece with less speech waits for the next one. */
  shortPiece: 1,
  /** But not longer than this, so that a single 'yes' gets its text too. */
  shortWaits: 2.5,

  /** The page throws the sound away until this long after the interviewer's last word. */
  deaf: 0.3,
  /** The countdown shows after this silence. */
  silence: 4,
  countdown: 3,

  /** 'I am done' waits at most this long for the text of open pieces. */
  waitForText: 8,
  /** Then a lost piece is sent again. After the last number it is lost for good. */
  sendAgain: [0.7, 2, 5],
  /** After this many lost pieces, one after the other, the page changes to typing. */
  lostPieces: 3,
  /** The page says that text is on its way when it needs longer than this. */
  slowText: 2,

  /** The first question waits this long for a voice that is almost ready. */
  waitForVoice: 1,
} as const
