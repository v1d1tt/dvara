import { defineConfig, devices } from '@playwright/test'

// Two builders work at the same time, so each one can choose own ports.
const port = Number(process.env.E2E_PORT ?? 4173)
const serverPort = port + 1000
const aiPort = port + 2000
const madeUpKeys = { GEMINI_API_KEY: 'x', CLOUDFLARE_ACCOUNT_ID: 'x', CLOUDFLARE_API_TOKEN: 'x' }

export default defineConfig({
  testDir: 'tests',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: { baseURL: `http://127.0.0.1:${port}`, trace: 'retain-on-failure' },
  projects: [
    { name: 'chromium', use: devices['Desktop Chrome'] },
    { name: 'firefox', use: devices['Desktop Firefox'] },
    { name: 'webkit', use: devices['Desktop Safari'] },
  ],
  webServer: [
    {
      // The made-up AI services. No test of a browser calls a real one.
      command: `uv run python -m tests.fake_ai_server ${aiPort}`,
      cwd: '../server',
      url: `http://127.0.0.1:${aiPort}`,
    },
    {
      command: `uv run uvicorn config.asgi:application --port ${serverPort} --lifespan off`,
      cwd: '../server',
      url: `http://127.0.0.1:${serverPort}/api/health`,
      env: { AI_ADDRESS: `http://127.0.0.1:${aiPort}`, POTS_TIMES: '100', ...madeUpKeys },
    },
    {
      // It serves `dist`, so `pnpm build` must run first.
      command: `pnpm preview --port ${port} --strictPort --host 127.0.0.1`,
      url: `http://127.0.0.1:${port}`,
      env: { SERVER_URL: `http://127.0.0.1:${serverPort}` },
    },
  ],
})
