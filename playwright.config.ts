import { defineConfig } from '@playwright/test'
import StartLimit from './tests/support/StartLimit'

export default defineConfig({
  testDir: 'tests/browser',
  outputDir: 'dist/test-results',
  reporter: 'list',
  use: { baseURL: 'http://127.0.0.1:18476' },
  webServer: {
    command: 'bun tests/support/serve.ts',
    url: 'http://127.0.0.1:18476',
    timeout: StartLimit.MILLISECONDS,
    gracefulShutdown: { signal: 'SIGTERM', timeout: 5000 },
  },
})
