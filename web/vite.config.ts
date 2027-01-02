import { vanillaExtractPlugin } from '@vanilla-extract/vite-plugin'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import host from '../vercel.json' with { type: 'json' }
import { hostHeaders } from './tools/hostHeaders'
import { packed } from './tools/packed'

const server = process.env.SERVER_URL ?? 'http://127.0.0.1:8000'
// The server sees the address of the page, as on the live site. The cookies and the way back from
// GitHub and Google need it.
const target = { target: server, changeOrigin: false }
const proxy = { '/api': target, '/_allauth': target, '/accounts': target }

export default defineConfig({
  plugins: [packed(), react(), vanillaExtractPlugin(), hostHeaders(host.headers)],
  // The policy header allows no `data:` addresses for scripts and fonts.
  build: { assetsInlineLimit: 0 },
  server: { proxy },
  preview: { proxy },
  test: { environment: 'jsdom', include: ['src/**/*.test.{ts,tsx}'] },
})
