import type { Plugin } from 'vite'

interface Rule {
  source: string
  headers: { key: string; value: string }[]
}

/** `vite preview` sends the headers of the live site, so the tests in the browsers prove them. The
 * sources of `vercel.json` are simple enough to be read as regular expressions. */
export function hostHeaders(rules: Rule[]): Plugin {
  return {
    name: 'host-headers',
    configurePreviewServer(server) {
      server.middlewares.use((request, response, next) => {
        const path = (request.url ?? '').split('?')[0] ?? ''
        const sent = rules
          .filter(({ source }) => new RegExp(`^${source}$`).test(path))
          .flatMap(({ headers }) => headers)
        for (const { key, value } of sent) response.setHeader(key, value)
        // The live site leaves its headers out of a 304, and WebKit checks exactly these.
        const writeHead = response.writeHead
        response.writeHead = (status: number, ...rest: never[]) => {
          if (status === 304) for (const { key } of sent) response.removeHeader(key)
          return writeHead.call(response, status, ...rest)
        }
        next()
      })
    },
  }
}
