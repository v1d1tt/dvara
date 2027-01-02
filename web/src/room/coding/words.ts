import type { Result } from '../../run/runner'
import type { Language } from '../../run/tools'

export const names: Record<Language, string> = {
  cpp: 'C++',
  python: 'Python',
  javascript: 'JavaScript',
}

/** The differences that surprise most, always in view. */
export const inShort: Record<Language, string> = {
  cpp: 'No exceptions, no threads, long has 32 bits, and deep recursion stops early.',
  python: 'Only the standard library, no threads, and deep recursion stops early.',
  javascript: 'The input is in the variable input. Print with console.log.',
}

/** What is not the same as on a normal computer. */
export const differences: Record<Language, string[]> = {
  cpp: [
    'This is C++20 with the standard library, also <bits/stdc++.h>.',
    'try, catch and throw do not compile, and there are no threads.',
    'long has 32 bits. Take long long for large numbers.',
    'The stack has 8 MB, and the program can use 256 MB of memory.',
  ],
  python: [
    'This is Python 3.14 with its standard library. numpy and other packages are not here.',
    'There are no threads and no other programs.',
    'Recursion stops at about 1,000 calls. sys.setrecursionlimit helps only a little.',
    'It runs slower than on your computer, about half as fast.',
  ],
  javascript: [
    'The whole input is in the variable input, as one text. Print with console.log.',
    'There is no require, no page and no network.',
    'Very deep recursion stops with an error.',
  ],
}

/** What happened to a program. It says what the program did, never if the idea is right. */
export function endOf({ why, code, line, kind }: Result, seconds: number): string {
  const place = line > 0 ? ` in line ${line}` : ''
  switch (why) {
    case 'end':
      return code === 0 ? 'The program ended.' : `The program ended with the code ${code}.`
    case 'error':
      return `The program stopped with an error${place}${kind ? `: ${kind}` : ''}.`
    case 'compile':
      return `The code does not compile. The first problem is${place || ' below'}.`
    case 'time':
      return `The program did not end in ${seconds} seconds, so it was stopped. Look for a loop that never ends, or for slow steps.`
    case 'output':
      return 'The program printed more than 1 MB, so it was stopped. Look for a loop that prints too often.'
    case 'memory':
      return 'The program needs too much memory, so it was stopped.'
    case 'deep':
      return `The recursion goes too deep${place}. Look for a call that never stops, or use a loop.`
    case 'crash':
      return 'The program crashed. Look for a place outside an array, an empty pointer, or a list that grows without an end.'
    case 'stopped':
      return 'You stopped the program.'
    case 'start':
      return 'The program could not start. Run it again.'
  }
}

export const size = (bytes: number) => `${Math.max(1, Math.round(bytes / 1_000_000))} MB`
