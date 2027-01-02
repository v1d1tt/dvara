import { readFile } from 'node:fs/promises'
import { basename } from 'node:path'
import { promisify } from 'node:util'
import { gzip } from 'node:zlib'
import type { Plugin } from 'vite'

const pack = promisify(gzip)

/** `import clang from 'file.wasm?packed'` gives `{ name, url, bytes }` of a gzip copy of the file.
 *
 * The compilers are large. Here they are compressed once, in the build. So the download has a known
 * size for the progress, every browser gets the small file, and nothing depends on what the host
 * compresses. The ending `.bin` says 'only bytes': no server adds an encoding of its own. */
export function packed(): Plugin {
  let isBuild = false
  const inDev = new Map<string, string>()
  return {
    name: 'packed',
    enforce: 'pre',
    configResolved(config) {
      isBuild = config.command === 'build'
    },
    async resolveId(id, from) {
      if (!id.endsWith('?packed')) return null
      const found = await this.resolve(id.slice(0, -'?packed'.length), from, { skipSelf: true })
      return found && `\0packed:${found.id.split('?')[0]}`
    },
    async load(id) {
      if (!id.startsWith('\0packed:')) return null
      const file = id.slice('\0packed:'.length)
      const name = basename(file)
      const source = await pack(await readFile(file), { level: isBuild ? 9 : 1 })
      let url = JSON.stringify(`/packed/${name}`)
      if (isBuild) {
        const made = this.emitFile({ type: 'asset', name: `${name}.bin`, source })
        url = `import.meta.ROLLDOWN_FILE_URL_${made}`
      } else inDev.set(`/packed/${name}`, file)
      const size = `bytes: ${source.length}`
      return `export default { name: ${JSON.stringify(name)}, url: ${url}, ${size} }`
    },
    configureServer(server) {
      server.middlewares.use(async (request, response, next) => {
        const file = inDev.get(request.url ?? '')
        if (!file) return next()
        response.setHeader('Content-Type', 'application/octet-stream')
        response.end(await pack(await readFile(file), { level: 1 }))
      })
    },
  }
}
