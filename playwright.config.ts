import { defineConfig, devices } from '@playwright/test'

const production = process.env.PLAYWRIGHT_PRODUCTION === '1'
const port = process.env.PLAYWRIGHT_PORT ?? '3000'
const baseURL = 'http://127.0.0.1:' + port

export default defineConfig({
  testDir: './tests/e2e',
  use: {
    baseURL,
    reducedMotion: process.env.PLAYWRIGHT_REDUCED_MOTION === '1' ? 'reduce' : 'no-preference',
    ...devices['Desktop Chrome'],
  },
  webServer: {
    command: production ? 'npm start' : 'npm run dev',
    url: baseURL,
    env: { PORT: port },
    reuseExistingServer: !process.env.CI && !production,
  },
})
