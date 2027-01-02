import wasiDebug from '../../node_modules/@bjorn3/browser_wasi_shim/dist/debug.js?packed'
import wasiFile from '../../node_modules/@bjorn3/browser_wasi_shim/dist/fd.js?packed'
import wasiMemory from '../../node_modules/@bjorn3/browser_wasi_shim/dist/fs_mem.js?packed'
import wasiStore from '../../node_modules/@bjorn3/browser_wasi_shim/dist/fs_opfs.js?packed'
import wasiStart from '../../node_modules/@bjorn3/browser_wasi_shim/dist/index.js?packed'
import wasiTrace from '../../node_modules/@bjorn3/browser_wasi_shim/dist/strace.js?packed'
import wasi from '../../node_modules/@bjorn3/browser_wasi_shim/dist/wasi.js?packed'
import wasiNames from '../../node_modules/@bjorn3/browser_wasi_shim/dist/wasi_defs.js?packed'
import bundle from '../../node_modules/@yowasp/clang/gen/bundle.js?packed'
import core from '../../node_modules/@yowasp/clang/gen/llvm.core.wasm?packed'
import core2 from '../../node_modules/@yowasp/clang/gen/llvm.core2.wasm?packed'
import core3 from '../../node_modules/@yowasp/clang/gen/llvm.core3.wasm?packed'
import core4 from '../../node_modules/@yowasp/clang/gen/llvm.core4.wasm?packed'
import resources from '../../node_modules/@yowasp/clang/gen/llvm-resources.tar?packed'
import pythonCode from '../../node_modules/pyodide/pyodide.asm.mjs?packed'
import pythonWasm from '../../node_modules/pyodide/pyodide.asm.wasm?packed'
import pythonStart from '../../node_modules/pyodide/pyodide.mjs?packed'
import pythonLibrary from '../../node_modules/pyodide/python_stdlib.zip?packed'
import header from './stdc++.h?packed'

/** The files of each language. They come from our own site, and the browser keeps them. */

export type Language = 'cpp' | 'python' | 'javascript'

type Packed = typeof bundle

const FILES: Record<Language, Packed[]> = {
  cpp: [
    bundle,
    core,
    core2,
    core3,
    core4,
    resources,
    header,
    wasiDebug,
    wasiNames,
    wasiTrace,
    wasi,
    wasiFile,
    wasiMemory,
    wasiStore,
    wasiStart,
  ],
  python: [pythonStart, pythonCode, pythonWasm, pythonLibrary],
  javascript: [],
}

/** What the first visit loads. */
export const bytesOf = (language: Language) =>
  FILES[language].reduce((sum, file) => sum + file.bytes, 0)

const CACHE = 'dvara-run'

/** The unpacked bytes of each file, by its name. `onProgress` gets the part that is here, from 0
 * to 1. */
export async function filesOf(
  language: Language,
  onProgress: (part: number) => void,
  signal: AbortSignal,
): Promise<Record<string, ArrayBuffer>> {
  // A private window can have no cache.
  const cache = await caches.open(CACHE).catch(() => undefined)
  let here = 0
  const load = async ({ name, url, bytes }: Packed) => {
    let packed = await cache?.match(url).then((kept) => kept?.blob())
    if (packed?.size !== bytes) {
      const response = await fetch(url, { signal })
      const parts: Uint8Array<ArrayBuffer>[] = []
      const reader = response.ok ? response.body?.getReader() : undefined
      for (let part = await reader?.read(); part?.value; part = await reader?.read()) {
        parts.push(part.value)
        here += part.value.length
        onProgress(Math.min(1, here / bytesOf(language)))
      }
      packed = new Blob(parts)
      // For example the page of a hotel network in place of the file.
      if (packed.size !== bytes) throw new Error('not the file')
      // Nobody waits for it: a private window can forget at once what it just saved.
      cache?.put(url, new Response(packed)).catch(() => {})
    }
    const plain = packed.stream().pipeThrough(new DecompressionStream('gzip'))
    return [name, await new Response(plain).arrayBuffer()] as const
  }
  const files = Object.fromEntries(await Promise.all(FILES[language].map(load)))
  await forgetOldFiles(cache).catch(() => {})
  return files
}

/** The files of older versions. Without this, each new version would take 27 MB more. */
async function forgetOldFiles(cache: Cache | undefined) {
  const now = Object.values(FILES).flatMap((files) => files.map(({ url }) => url))
  for (const { url } of (await cache?.keys()) ?? []) {
    if (!now.includes(new URL(url).pathname)) await cache?.delete(url)
  }
}
