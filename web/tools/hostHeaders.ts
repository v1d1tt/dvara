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
        for (const { source, headers } of rules) {
          if (!new RegExp(`^${source}$`).test(path)) continue
          for (const { key, value } of headers) response.setHeader(key, value)
        }
        next()
      })
    },
  }
}
