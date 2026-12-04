import { defineConfig, devices } from '@playwright/test'

/**
 * Read environment variables from file.
 * https://github.com/motdotla/dotenv
 */
import { config as loadEnv } from 'dotenv'

// The e2e web server inherits this env, so it also uses the test database.
loadEnv({ path: 'test.env', override: true })

/**
 * See https://playwright.dev/docs/test-configuration.
 */
export default defineConfig({
  testDir: './tests/e2e',
  // The cache tests need `next build && next start` (`next dev` keeps no cache): `npm run test:e2e:prod` runs them.
  testIgnore: ['**/public-cache.e2e.spec.ts'],
  /* Fail the build on CI if you accidentally left test.only in the source code. */
  forbidOnly: !!process.env.CI,
  /* Retry on CI only */
  retries: process.env.CI ? 2 : 0,
  /* Opt out of parallel tests on CI. */
  workers: 1,
  fullyParallel: false,
  /* Reporter to use. See https://playwright.dev/docs/test-reporters */
  reporter: [['list'], ['html', { open: 'never' }]],
  // The first visit to a route compiles it in `next dev`, which can take a while.
  timeout: 60_000,
  /* Shared settings for all the projects below. See https://playwright.dev/docs/api/class-testoptions. */
  use: {
    /* Base URL to use in actions like `await page.goto('/')`. */
    baseURL: 'http://localhost:3000',

    /* Collect trace when retrying the failed test. See https://playwright.dev/docs/trace-viewer */
    trace: 'on-first-retry',
    // Staff use the Thai admin UI; Payload picks the UI language from the browser.
    locale: 'th-TH',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], channel: 'chromium' },
    },
  ],
  webServer: {
    command: 'npm run dev',
    reuseExistingServer: false,
    // `/` answers 404 while the test database has no root book, so wait on an URL that always answers 200.
    url: 'http://localhost:3000/api/users/me',
    // A cold `next dev` start compiles Payload and pushes the schema before it answers.
    timeout: 300_000,
  },
})
