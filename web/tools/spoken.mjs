/**
 * Work with the two voices outside the site. It needs Chromium and `ffmpeg`.
 *
 *   node tools/spoken.mjs samples        the short samples of the voices, for the setup page
 *   node tools/spoken.mjs sounds         made-up answers, for the tests in the browsers
 *   node tools/spoken.mjs words [...]    which technical words does a listener not understand?
 *
 * `words` sends the sound to Workers AI, about 200 units for each voice. It needs
 * CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN. With words behind it, it checks only those.
 * A word that fails gets another spelling in server/content/spoken.json. Then run it again.
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from '@playwright/test'
import { createServer } from 'vite'

const web = join(import.meta.dirname, '..')
const VOICES = ['delia', 'aditya']
const SAMPLE = 'Hello. I ask the questions in your interview. Take your time to think.'
const SOUNDS = {
  first: 'The first thread holds a lock, and the second thread waits for it.',
  two: 'Each thread holds one lock. Then both threads wait, and nobody goes on.',
  interviewer: 'This is the interviewer. These words are not a part of the answer.',
}
const LISTENER = '@cf/openai/whisper-large-v3-turbo'

const headers = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'credentialless',
}
const server = await createServer({ root: web, logLevel: 'error', server: { port: 0, headers } })
await server.listen()
const browser = await chromium.launch()
const page = await browser.newPage()
// The page of the site opens without a server. Only its code for the voice is needed.
await page.route('**/api/**', (route) => route.abort())
await page.goto(`http://localhost:${server.httpServer.address().port}/terms`)

/** The sound as 24 kHz, 32 bit, one channel. */
async function say(text, voice) {
  const sound = await page.evaluate(
    async ([text, voice]) => {
      const { load } = await import('/src/voice/phonon.ts')
      const { spelled } = await import('/src/voice/speaker.ts')
      window.model ??= load(() => {})
      const model = await window.model
      const parts = []
      for await (const part of model.stream(spelled(text, voice), { voice })) parts.push(part)
      const bytes = new Uint8Array(await new Blob(parts).arrayBuffer())
      let letters = ''
      for (let i = 0; i < bytes.length; i += 32768) {
        letters += String.fromCharCode(...bytes.subarray(i, i + 32768))
      }
      return btoa(letters)
    },
    [text, voice],
  )
  return Buffer.from(sound, 'base64')
}

const change = (sound, ...form) =>
  execFileSync(
    'ffmpeg',
    ['-v', 'error', '-f', 'f32le', '-ar', '24000', '-ac', '1', '-i', '-', ...form, '-'],
    { input: sound, maxBuffer: 1e8 },
  )
// Without this, ffmpeg writes its own version into the file, and a second run changes it.
const PLAIN = ['-fflags', '+bitexact', '-flags:a', '+bitexact']
function wav(sound) {
  const file = change(sound, '-ar', '16000', '-c:a', 'pcm_s16le', ...PLAIN, '-f', 'wav')
  // Into a pipe, ffmpeg cannot write how long the sound is.
  file.writeUInt32LE(file.length - 8, 4)
  file.writeUInt32LE(file.length - 44, 40)
  return file
}
const mp3 = (sound) => change(sound, '-b:a', '64k', ...PLAIN, '-f', 'mp3')

async function hear(sound) {
  const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token } = process.env
  const url = `https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${LISTENER}`
  const answer = await fetch(url, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}` },
    body: JSON.stringify({ audio: sound.toString('base64'), language: 'en', vad_filter: true }),
  })
  if (!answer.ok) throw new Error(`The listener answered ${answer.status}`)
  units += Number(answer.headers.get('cf-ai-neurons'))
  return (await answer.json()).result.text
}
let units = 0

/** 'Hash map', 'hash-map' and 'hashmap' are the same word. */
const plain = (text) =>
  text
    .toLowerCase()
    .replaceAll('c++', 'c plus plus')
    .replace(/o\((.*?)\)/g, 'o of $1')
    .replace(/[^a-z0-9]/g, '')

async function checkWords(asked) {
  const print = 'print(json.dumps(sorted({t for c in cards().values() for t in c.terms})))'
  const all = asked.length
    ? asked
    : JSON.parse(
        execFileSync(
          'uv',
          ['run', 'python', '-c', `import json; from content.library import cards; ${print}`],
          { cwd: join(web, '../server'), encoding: 'utf8' },
        ),
      )
  for (const voice of VOICES) {
    const before = units
    const missed = async (terms, sentence) => {
      const heard = await hear(wav(await say(sentence, voice)))
      return terms.filter((term) => !plain(heard).includes(plain(term))).map((t) => [t, heard])
    }
    const again = []
    for (let i = 0; i < all.length; i += 4) {
      const terms = all.slice(i, i + 4)
      again.push(...(await missed(terms, `Let us talk about ${terms.join(', and ')}.`)))
    }
    // A word in a list has little around it. In an own sentence many of them are clear.
    const wrong = []
    for (const [term] of again)
      wrong.push(...(await missed([term], `What do you know about ${term}?`)))
    const good = all.length - wrong.length
    console.log(`${voice}: ${good} of ${all.length} words, ${Math.round(units - before)} units`)
    for (const [term, heard] of wrong) console.log(`  ${term}: ${heard}`)
  }
}

const [, , job, ...rest] = process.argv
try {
  if (job === 'samples') {
    mkdirSync(join(web, 'src/voice/samples'), { recursive: true })
    for (const voice of VOICES) {
      writeFileSync(join(web, `src/voice/samples/${voice}.mp3`), mp3(await say(SAMPLE, voice)))
    }
  } else if (job === 'sounds') {
    mkdirSync(join(web, 'tests/sounds'), { recursive: true })
    for (const [name, text] of Object.entries(SOUNDS)) {
      writeFileSync(join(web, `tests/sounds/${name}.wav`), wav(await say(text, 'delia')))
    }
  } else if (job === 'words') {
    await checkWords(rest)
  } else {
    console.log('Say what to do: samples, sounds or words.')
  }
} finally {
  await browser.close()
  await server.close()
}
