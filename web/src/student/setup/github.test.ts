import { afterEach, expect, test, vi } from 'vitest'
import { bytesOf, choose, look, MOST_BYTES, MOST_FILES, nameOf, read } from './github'

const SHA = 'a'.repeat(40)
const signal = new AbortController().signal
const blob = (path: string, size = 900, mode = '100644') => ({ path, size, mode, type: 'blob' })
const json = (body: unknown, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers })

/** The made-up GitHub: answers by the end of the address. */
function github(answers: Record<string, () => Response>) {
  const asked: string[] = []
  vi.stubGlobal('fetch', async (address: string) => {
    asked.push(address)
    const key = Object.keys(answers).find((end) => address.endsWith(end))
    if (!key) throw new TypeError('no network')
    return answers[key]?.()
  })
  return asked
}
const repo = (tree: object[]) =>
  github({
    '/commits?per_page=1': () => json([{ sha: SHA }]),
    '?recursive=1': () => json({ tree }),
  })

afterEach(() => vi.unstubAllGlobals())

test.each([
  ['asha/notes-app', 'asha/notes-app'],
  [' https://github.com/asha/notes.app/tree/main/src ', 'asha/notes.app'],
  ['github.com/asha/notes-app.git', 'asha/notes-app'],
  ['git@github.com:asha/notes-app.git', 'asha/notes-app'],
])('reads the name in %s', (typed, name) => {
  expect(nameOf(typed)).toBe(name)
})

test.each([
  ['notes'],
  ['asha/..'],
  ['asha/.'],
  ['https://example.com/asha/notes'],
  ['a b/c'],
  [''],
])('refuses %s', (typed) => {
  expect(nameOf(typed)).toBeNull()
})

test('two calls give the commit, the README and the files with code', async () => {
  const asked = repo([
    blob('README.md'),
    blob('src/search.py'),
    blob('src/link.py', 900, '120000'),
    { path: 'src', type: 'tree', mode: '040000' },
  ])
  const found = await look('asha/notes', signal)
  expect(found).toMatchObject({ name: 'asha/notes', commit: SHA, chosen: ['src/search.py'] })
  expect(found.readme?.path).toBe('README.md')
  expect(found.files.map(({ path }) => path)).toEqual(['src/search.py'])
  expect(asked).toEqual([
    'https://api.github.com/repos/asha/notes/commits?per_page=1',
    `https://api.github.com/repos/asha/notes/git/trees/${SHA}?recursive=1`,
  ])
})

test.each([
  [true, true],
  [false, false],
  [undefined, false],
])('GitHub says truncated %s', async (truncated, isCut) => {
  github({
    '/commits?per_page=1': () => json([{ sha: SHA }]),
    '?recursive=1': () => json({ tree: [blob('src/search.py')], truncated }),
  })
  expect((await look('asha/notes', signal)).isCut).toBe(isCut)
})

test('no file that is not the own code, and never one with a secret', async () => {
  const wrong = [
    '.env',
    '.env.local',
    'config/.env.py',
    'server/secrets.py',
    'aws-credentials.ts',
    'id_rsa',
    'key.pem',
    'package-lock.json',
    'yarn.lock',
    'node_modules/left-pad/index.js',
    'web/dist/app.js',
    'app.min.js',
    'src/app.test.ts',
    'tests/test_app.py',
    'data/load.py',
    'logo.png',
    'notes.csv',
    'api.d.ts',
    'vite.config.ts',
    'blog/migrations/0001_initial.py',
    '.github/scripts/run.sh',
  ]
  repo([...wrong.map((path) => blob(path)), blob('src/app.ts'), blob('src/large.ts', 90_000)])
  const found = await look('asha/notes', signal)
  expect(found.files.map(({ path }) => path)).toEqual(['src/app.ts'])
})

test('the rule takes at most 12 files and 200 KB, and lets the folders take turns', () => {
  const many = Array.from({ length: 20 }, (_, n) => ({ path: `web/${n}.ts`, size: 9000 - n }))
  const files = [...many, { path: 'server/search.py', size: 500 }]
  const chosen = choose(files)
  expect(chosen).toHaveLength(MOST_FILES)
  expect(chosen).toContain('server/search.py')
  expect(chosen).toEqual(choose([...files].reverse()))

  const large = Array.from({ length: 10 }, (_, n) => ({ path: `${n}.ts`, size: 50_000 }))
  expect(choose(large, 10_000)).toHaveLength(Math.floor((MOST_BYTES - 10_000) / 50_000))
})

test.each([
  [404, {}, 'missing', null],
  [409, {}, 'empty', null],
  [403, { 'x-ratelimit-reset': '1798900000' }, 'limit', new Date(1798900000_000)],
  [429, {}, 'limit', null],
  [500, {}, 'offline', null],
])('GitHub says %i', async (status, headers, trouble, until) => {
  github({ '/commits?per_page=1': () => json({}, status, headers) })
  await expect(look('asha/notes', signal)).rejects.toMatchObject({ trouble, until })
})

test('a repo without code, and no network', async () => {
  repo([blob('README.md'), blob('photo.jpg')])
  await expect(look('asha/notes', signal)).rejects.toMatchObject({ trouble: 'no_files' })
  github({})
  await expect(look('asha/notes', signal)).rejects.toMatchObject({ trouble: 'offline' })
})

test('reads the README first and all files of one commit, and only the code of a notebook', async () => {
  const notebook = {
    cells: [
      { cell_type: 'markdown', source: ['words'] },
      { cell_type: 'code', source: ['a = 1\n', 'b = 2'], outputs: ['x'.repeat(1000)] },
      { cell_type: 'code', source: 'print(a)' },
    ],
  }
  const asked = github({
    'README.md': () => new Response('Notes'),
    'a%20b.py': () => new Response('x = 1'),
    'run.ipynb': () => json(notebook),
    'empty.py': () => new Response('\n'),
  })
  const found = {
    name: 'asha/notes',
    commit: SHA,
    readme: { path: 'README.md', size: 5 },
    files: [],
    chosen: [],
    isCut: false,
  }
  expect(await read(found, ['src/a b.py', 'run.ipynb', 'empty.py'], signal)).toEqual([
    { path: 'README.md', text: 'Notes' },
    { path: 'src/a b.py', text: 'x = 1' },
    { path: 'run.ipynb', text: 'a = 1\nb = 2\n\nprint(a)' },
  ])
  expect(
    asked.every((one) => one.startsWith(`https://raw.githubusercontent.com/asha/notes/${SHA}/`)),
  ).toBe(true)
  expect(bytesOf('é')).toBe(2)
})
