import { defineConfig, devices } from '@playwright/test'

/**
 * Read environment variables from file.
 * https://github.com/motdotla/dotenv
 */
import { config as loadEnv } from 'dotenv'

// The e2e web server inherits this env, so it also uses the test database.
loadEnv({ path: 'test.env', override: true })

// The server listens on 127.0.0.1 only, as deploy/systemd/menubook.service starts it on the VM (`-H 127.0.0.1`), and
// the tests reach it at that address, as Nginx and the checks on the VM do.
const BASE_URL = 'http://127.0.0.1:3000'

/**
 * The browser tests against a production server (`next build && next start`), where the public pages are cached (ISR).
 * The same as playwright.config.ts, except the web server command, its address and start-up time, the origin whose
 * login cookie counts, and it runs every test file.
 * See https://playwright.dev/docs/test-configuration.
 */
export default defineConfig({
  testDir: './tests/e2e',
  /* Fail the build on CI if you accidentally left test.only in the source code. */
  forbidOnly: !!process.env.CI,
  /* Retry on CI only */
  retries: process.env.CI ? 2 : 0,
  /* Opt out of parallel tests on CI. */
  workers: 1,
  fullyParallel: false,
  /* Reporter to use. See https://playwright.dev/docs/test-reporters */
  reporter: [['list'], ['html', { open: 'never' }]],
  timeout: 60_000,
  /* Shared settings for all the projects below. See https://playwright.dev/docs/api/class-testoptions. */
  use: {
    /* Base URL to use in actions like `await page.goto('/')`. */
    baseURL: BASE_URL,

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
    command: 'npm run build && npm run start -- -H 127.0.0.1 -p 3000',
    // The back office pages come from this origin, so Payload must accept the login cookie from it (test.env allows
    // http://localhost:3000, the address of playwright.config.ts).
    env: { ALLOWED_ORIGINS: BASE_URL },
    reuseExistingServer: false,
    // `/` answers 404 while the test database has no root book, so wait on an URL that always answers 200.
    url: `${BASE_URL}/api/users/me`,
    // A production build of the whole app comes first.
    timeout: 600_000,
  },
})
