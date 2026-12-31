import { defineConfig, devices } from '@playwright/test'

// Two builders work at the same time, so each one can choose own ports.
const port = Number(process.env.E2E_PORT ?? 4173)
const serverPort = port + 1000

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
      command: `uv run uvicorn config.asgi:application --port ${serverPort} --lifespan off`,
      cwd: '../server',
      url: `http://127.0.0.1:${serverPort}/api/health`,
    },
    {
      // It serves `dist`, so `pnpm build` must run first.
      command: `pnpm preview --port ${port} --strictPort --host 127.0.0.1`,
      url: `http://127.0.0.1:${port}`,
      env: { SERVER_URL: `http://127.0.0.1:${serverPort}` },
    },
  ],
})
