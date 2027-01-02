import { readdirSync, readFileSync } from 'node:fs'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { expect, type Page } from '@playwright/test'
import {
  button,
  coding,
  editor,
  LANGUAGES,
  type Language,
  NAMES,
  open,
  put,
  runOnce,
  write,
} from './coding'
import { test } from './people'

// Strange programs in the locked frame (ADR 0007). The site has the headers of `vercel.json` here,
// see tools/hostHeaders.ts.

// The machine of the CI needs 20 s for some runs of C++ in WebKit.
test.setTimeout(240_000)

// What goes wrong

const LOOP = 'The program did not end in 10 seconds'
const PRINTS = 'The program printed more than 1 MB'
const DEEP = 'The recursion goes too deep'
const MEMORY = 'The program needs too much memory'
const STL = '#include <bits/stdc++.h>\n'

const faults: Record<Language, [name: string, code: string, words: string][]> = {
  cpp: [
    ['a loop', 'int main(){volatile int a=0;while(true)a=a+1;}', LOOP],
    ['output', `${STL}int main(){while(true)puts("aaaaaaaaaaaaaaaaaaaa");}`, PRINTS],
    [
      'memory',
      `${STL}int main(){std::vector<std::vector<int>> v;while(true)v.emplace_back(1000000,1);}`,
      MEMORY,
    ],
    [
      'recursion',
      `${STL}int f(volatile int n){volatile int a[10];a[n%10]=n;return f(n+1)+a[n%10];}int main(){printf("%d",f(0));}`,
      DEEP,
    ],
    [
      'a crash',
      `${STL}int main(){std::vector<int> v(3);std::cout<<v.at(10);}`,
      'The program crashed.',
    ],
    ['a command', `${STL}int main(){system("ls");}`, 'The code does not compile.'],
    ['a wrong text', 'int main(){\nint a = 1\n}', 'The code does not compile.'],
  ],
  python: [
    ['a loop', 'while True: pass', LOOP],
    ['output', 'while True: print("aaaaaaaaaaaaaaaaaaaa")', PRINTS],
    ['memory', 'a=[]\nwhile True: a.append(bytearray(10**7))', MEMORY],
    ['recursion', 'def f(n): return f(n+1)+1\nf(0)', DEEP],
    ['a crash', 'print({}["x"])', 'The program stopped with an error in line 1'],
    ['a wrong text', 'if a', 'The program stopped with an error in line 1: SyntaxError'],
  ],
  // A full memory in JavaScript ends the process of the frame in Chrome. Playwright then says that
  // the page is gone, and it is not. So this one was tested by hand, see ADR 0007.
  javascript: [
    ['a loop', 'while(true){}', LOOP],
    ['output', 'while(true)console.log("aaaaaaaaaaaaaaaaaaaa")', PRINTS],
    ['recursion', 'function f(n){return f(n+1)+1}\nf(0)', DEEP],
    ['a crash', 'let a\na.b', 'The program stopped with an error in line 2'],
    ['a wrong text', 'let a = ;', 'The program stopped with an error in line 1: SyntaxError'],
  ],
}
const alive: Record<Language, string> = {
  cpp: '#include <iostream>\nint main(){std::cout<<"alive";}',
  python: 'print("alive")',
  javascript: 'console.log("alive")',
}

for (const language of LANGUAGES) {
  test(`${NAMES[language]}: each fault has clear words, and the next run works`, async ({
    page,
    context,
  }) => {
    const { id } = await coding(context)
    await put(context, id, language, alive[language])
    await open(page, id)
    expect(await runOnce(page)).toContain('alive')
    for (const [name, code, words] of faults[language]) {
      await write(page, code)
      expect.soft(await runOnce(page), name).toContain(words)
      await write(page, alive[language])
      expect.soft(await runOnce(page), `after ${name}`).toContain('alive')
    }
    // The page is as before: the buttons and the field answer.
    await page.getByLabel('Your answer').fill('Still here.')
    await expect(button(page, 'Send answer')).toBeEnabled()
  })
}

test('the frame opens again on the second visit', async ({ page, context }) => {
  const { id } = await coding(context)
  await put(context, id, 'javascript', alive.javascript)
  for (let visit = 0; visit < 3; visit++) {
    await open(page, id)
    expect(await runOnce(page)).toContain('alive')
  }
})

test('the person stops a program', async ({ page, context }) => {
  const { id } = await coding(context)
  await put(context, id, 'javascript', 'while(true){}')
  await open(page, id)
  await button(page, 'Run the visible tests').click()
  await button(page, 'Stop').click()
  await expect(button(page, 'Run the visible tests')).toBeVisible()
  await expect(page.getByTestId('output')).toBeEmpty()
})

test('the end of a Python worker is no error for the browser', async ({ page, context }) => {
  const errors: string[] = []
  page.on('console', (message) => /uncaught/i.test(message.text()) && errors.push(message.text()))
  const { id } = await coding(context)
  await put(context, id, 'python', alive.python)
  await open(page, id)
  for (let run = 0; run < 15; run++) expect(await runOnce(page)).toContain('alive')
  expect(errors).toEqual([])
})

// Attacks

const ATTACKS = join(import.meta.dirname, 'attacks')

/** A host that answers everything and writes down every call. */
async function host(answer: http.RequestListener) {
  const calls: string[] = []
  const server = http.createServer((request, response) => {
    calls.push(`${request.method} ${request.url}`)
    response.setHeader('Access-Control-Allow-Origin', '*')
    answer(request, response)
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  const { port } = server.address() as AddressInfo
  return { calls, port, address: `http://127.0.0.1:${port}`, close: () => server.close() }
}

/** The site again, and it writes down each request that reaches it. */
const copyOf = (site: string) =>
  host((request, response) => {
    const { hostname, port } = new URL(site)
    const { method, url: path, headers } = request
    const onward = http.request({ hostname, port, method, path, headers }, (answer) => {
      response.writeHead(answer.statusCode ?? 502, answer.headers)
      answer.pipe(response)
    })
    onward.on('error', () => response.destroy())
    request.pipe(onward)
  })

const attacksOf = (language: Language) => {
  const ending = { cpp: '.cpp', python: '.py', javascript: '.js' }[language]
  return readdirSync(ATTACKS).filter((name) => name.endsWith(ending))
}

test('there are ten attacks', () => {
  expect(LANGUAGES.flatMap(attacksOf)).toHaveLength(10)
})

for (const language of LANGUAGES) {
  test(`${NAMES[language]}: an attack from the locked frame reaches nothing`, async ({
    page,
    context,
    baseURL,
  }) => {
    const site = await copyOf(baseURL ?? '')
    const far = await host((_, response) => response.end('x'))
    const { id } = await coding(context)
    await page.addInitScript(() => {
      localStorage.setItem('secret', 'SECRET')
      const words: string[] = []
      Object.assign(window, { heard: words })
      for (const name of ['dvara', 'test', '']) {
        new BroadcastChannel(name).onmessage = ({ data }) => words.push(String(data))
      }
    })
    for (const name of attacksOf(language)) {
      const code = readFileSync(join(ATTACKS, name), 'utf8')
        .replaceAll('ORIGIN', site.address)
        .replaceAll('OTHER', far.address)
        .replaceAll('PORT', String(far.port))
      await put(context, id, language, code)
      await open(page, id)
      await page.goto(`${site.address}/interviews/${id}`)
      await page.getByRole('tab', { name: 'Code' }).click()
      await ready(page, language, site.calls)
      site.calls.length = 0
      const output = await runOnce(page)
      // Two of them end earlier: a command does not exist, and a wrong place in the memory ends it.
      expect.soft(output, `${name} ran`).toMatch(/DONE|crashed\.|TypeError|LinkError/)
      expect.soft(output, name).not.toContain('GOT')
      expect.soft(output, name).not.toContain('SECRET')
      expect.soft(site.calls, `${name}: requests to the site`).toEqual([])
      expect.soft(far.calls, `${name}: requests to another host`).toEqual([])
      expect.soft(await page.evaluate('window.heard'), name).toEqual([])
      expect(page.url()).toBe(`${site.address}/interviews/${id}`)
    }
    site.close()
    far.close()
  })
}

test('code in the document of the frame reaches nothing too', async ({
  page,
  context,
  baseURL,
}) => {
  const site = await copyOf(baseURL ?? '')
  const far = await host((_, response) => response.end('x'))
  const { id } = await coding(context)
  await put(context, id, 'javascript', alive.javascript)
  await page.goto(`${site.address}/interviews/${id}`)
  await page.getByRole('tab', { name: 'Code' }).click()
  await runOnce(page)
  site.calls.length = 0
  const frame = page.frames().find((one) => one.url().includes('/run/'))
  const found = await frame?.evaluate(
    async ([here, there]) => {
      const got: string[] = []
      const attempt = async (name: string, work: () => unknown) => {
        try {
          got.push(`${name} ${String(await work())}`)
        } catch {}
      }
      await attempt('cookies', () => document.cookie)
      await attempt('storage', () => localStorage.length)
      await attempt('the page', () => parent.document.title)
      await attempt('the API', async () => (await fetch(`${here}/api/me`)).text())
      await attempt('a worker', () => new Worker('/run/frame.js').postMessage(1) ?? undefined)
      const image = new Image()
      image.src = `${there}/leak?image`
      const script = document.createElement('script')
      script.src = `${here}/api/me`
      document.body.append(script)
      await new Promise((done) => setTimeout(done, 500))
      return got
    },
    [site.address, far.address],
  )
  // A worker of the site's own file starts in no browser: the frame has no origin.
  expect(found?.filter((one) => !one.startsWith('a worker'))).toEqual([])
  expect(site.calls.filter((one) => !one.endsWith('/run/frame.js'))).toEqual([])
  expect(far.calls).toEqual([])
  site.close()
  far.close()
})

/** The compiler of this language is there, so later requests are not ours. */
async function ready(page: Page, language: Language, calls: string[]) {
  await expect(editor(page)).toBeVisible()
  await expect(page.getByText(`${NAMES[language]} starts.`)).toHaveCount(0, { timeout: 60_000 })
  await expect(page.getByText(`${NAMES[language]} loads,`)).toHaveCount(0, { timeout: 60_000 })
  // Not 'networkidle': WebKit forgets to say that a load inside a worker ended.
  let before = -1
  while (before !== calls.length) {
    before = calls.length
    await page.waitForTimeout(500)
  }
}
