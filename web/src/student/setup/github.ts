/** Reads a public repo from GitHub in this browser, without an account. GitHub allows 60 such
 * calls in an hour for a network address. So there are two calls, and the files come from another
 * address that does not count. */

export const MOST_FILES = 12
/** The server takes no more for one repo. */
export const MOST_BYTES = 200 * 1024
/** A larger file is almost never written by hand. A notebook holds its pictures too. */
const MOST_FOR_A_FILE = 60 * 1024
const MOST_FOR_A_NOTEBOOK = 3 * 1024 * 1024
const MOST_IN_THE_LIST = 300

export type RepoTrouble = 'name' | 'missing' | 'empty' | 'limit' | 'no_files' | 'offline'

export class RepoProblem extends Error {
  constructor(
    readonly trouble: RepoTrouble,
    /** For the limit: when GitHub answers again. */
    readonly until: Date | null = null,
  ) {
    super(`The repo is ${trouble}`)
  }
}

export type Entry = { path: string; size: number }
export type Found = {
  name: string
  commit: string
  readme: Entry | null
  /** All files with code that a person could choose. */
  files: Entry[]
  /** The paths that a fixed rule chose. */
  chosen: string[]
  /** GitHub left files out of its list, because there are too many. */
  isCut: boolean
}

/** Takes 'owner/name' and each address of a repo. */
export function nameOf(typed: string): string | null {
  const path = typed
    .trim()
    .replace(/^(?:https?:\/\/)?(?:www\.)?github\.com\//i, '')
    .replace(/^git@github\.com:/i, '')
  const found = /^([A-Za-z\d-]{1,39})\/([\w.-]{1,100}?)(?:\.git)?(?:[/?#].*)?$/.exec(path)
  return found && !/^\.+$/.test(found[2] ?? '') ? `${found[1]}/${found[2]}` : null
}

async function ask(path: string, signal: AbortSignal): Promise<unknown> {
  let answer: Response
  try {
    answer = await fetch(`https://api.github.com/repos/${path}`, {
      headers: { accept: 'application/vnd.github+json' },
      signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
    })
  } catch {
    throw new RepoProblem('offline')
  }
  if (answer.ok) return answer.json()
  if (answer.status === 403 || answer.status === 429) {
    const reset = Number(answer.headers.get('x-ratelimit-reset'))
    throw new RepoProblem('limit', reset ? new Date(reset * 1000) : null)
  }
  // A private repo gets the same answer as one that does not exist.
  if (answer.status === 404) throw new RepoProblem('missing')
  if (answer.status === 409) throw new RepoProblem('empty')
  throw new RepoProblem('offline')
}

type Blob = { path: string; type: string; mode: string; size?: number }

/** The newest commit first: then all files are from the same moment. */
export async function look(name: string, signal: AbortSignal): Promise<Found> {
  const commits = (await ask(`${name}/commits?per_page=1`, signal)) as { sha: string }[]
  const commit = commits[0]?.sha
  if (!commit) throw new RepoProblem('empty')
  const { tree, truncated } = (await ask(`${name}/git/trees/${commit}?recursive=1`, signal)) as {
    tree: Blob[]
    truncated?: boolean
  }
  // 120000 is a link to another file.
  const all = tree
    .filter(({ type, mode }) => type === 'blob' && mode !== '120000')
    .map(({ path, size = 0 }) => ({ path, size }))
  const files = all.filter(isCode).slice(0, MOST_IN_THE_LIST)
  const readme =
    all.find(
      ({ path, size }) => /^readme(?:\.(?:md|txt|rst))?$/i.test(path) && size < MOST_BYTES / 2,
    ) ?? null
  if (files.length === 0) throw new RepoProblem('no_files')
  return {
    name,
    commit,
    readme,
    files,
    chosen: choose(files, readme?.size ?? 0),
    isCut: truncated === true,
  }
}

const CODE =
  /\.(?:py|ipynb|js|jsx|mjs|ts|tsx|vue|svelte|java|kt|scala|c|cc|cpp|h|hpp|cs|go|rs|rb|php|swift|dart|m|r|jl|sql|sh|lua|ex|exs|hs)$/i
/** Folders with the code of others, with built files, with data or only with tests. */
const FOLDER =
  /(?:^|\/)(?:node_modules|vendor|third_party|bower_components|dist|build|out|target|bin|obj|coverage|venv|env|site-packages|__pycache__|migrations|generated|__generated__|fixtures|data|datasets?|tests?|__tests__|spec|e2e|\.[^/]+)\//i
const NAME =
  /(?:\.min\.|\.d\.ts$|\.config\.|\.(?:test|spec|stories)\.|_test\.|(?:^|\/)test_|_pb2?\.|\.pb\.|\.g\.dart$|(?:^|\/)(?:__init__|setup|conftest|manage|wsgi|asgi)\.py$)/i
/** The server refuses them too (`practice/api.py`). */
const SECRET =
  /(?:^|\/)(?:\.env[^/]*|[^/]*\.(?:pem|key|p12|pfx|keystore|jks)|id_[a-z0-9]+|\.npmrc|\.pypirc|\.netrc|[^/]*(?:secret|credential)[^/]*)$/i

const isCode = ({ path, size }: Entry) =>
  CODE.test(path) &&
  !FOLDER.test(path) &&
  !NAME.test(path) &&
  !SECRET.test(path) &&
  path.length <= 300 &&
  size > 0 &&
  size <= (isNotebook(path) ? MOST_FOR_A_NOTEBOOK : MOST_FOR_A_FILE)

const isNotebook = (path: string) => /\.ipynb$/i.test(path)
/** What a notebook brings is known only after reading. */
const weight = ({ path, size }: Entry) => (isNotebook(path) ? Math.min(size, 20_000) : size)

/** The largest files hold most of the work. The folders take turns, so that one of them does not
 * fill the list. The same repo always gives the same files. */
export function choose(files: Entry[], used = 0): string[] {
  const taken = new Map<string, number>()
  const order = [...files]
    .sort((a, b) => weight(b) - weight(a) || a.path.localeCompare(b.path))
    .map((file) => {
      const folder = file.path.slice(0, file.path.lastIndexOf('/') + 1)
      const turn = taken.get(folder) ?? 0
      taken.set(folder, turn + 1)
      return { ...file, turn: Math.floor(turn / 2) }
    })
    .sort((a, b) => a.turn - b.turn)
  const chosen: string[] = []
  let bytes = used
  for (const file of order) {
    if (chosen.length === MOST_FILES) break
    if (bytes + weight(file) > MOST_BYTES) continue
    bytes += weight(file)
    chosen.push(file.path)
  }
  return chosen
}

export const bytesOf = (text: string) => new TextEncoder().encode(text).length

/** Only the cells with code. The results of a notebook are data and pictures. */
function codeOf(notebook: string): string {
  type Cell = { cell_type: string; source: string | string[] }
  const { cells = [] } = JSON.parse(notebook) as { cells?: Cell[] }
  return cells
    .filter((cell) => cell.cell_type === 'code')
    .map(({ source }) => (Array.isArray(source) ? source.join('') : source))
    .join('\n\n')
}

export type CodeFile = { path: string; text: string }

/** The README comes first. All files are from the same commit. */
export async function read(
  { name, commit, readme }: Found,
  paths: string[],
  signal: AbortSignal,
): Promise<CodeFile[]> {
  const files = await Promise.all(
    [...(readme ? [readme.path] : []), ...paths].map(async (path) => {
      const address = path.split('/').map(encodeURIComponent).join('/')
      const limit = AbortSignal.any([signal, AbortSignal.timeout(20_000)])
      const answer = await fetch(`https://raw.githubusercontent.com/${name}/${commit}/${address}`, {
        signal: limit,
      }).catch(() => null)
      if (!answer) throw new RepoProblem('offline')
      if (answer.status === 429) throw new RepoProblem('limit')
      if (!answer.ok) throw new RepoProblem('missing')
      const text = await answer.text()
      try {
        return { path, text: isNotebook(path) ? codeOf(text) : text }
      } catch {
        return { path, text: '' } // A broken notebook.
      }
    }),
  )
  const full = files.filter(({ text }) => text.trim())
  if (full.length === 0) throw new RepoProblem('no_files')
  return full
}
