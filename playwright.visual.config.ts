import { defineConfig, devices } from '@playwright/test'

import { config as loadEnv } from 'dotenv'

// The app's web server inherits this env, so it uses the test database and media folder.
loadEnv({ path: 'test.env', override: true })

/**
 * The visual comparison: every page and interactive state of the legacy site against the same page of the app.
 * It builds and starts the app on port 3000, serves the legacy site (the parent folder, read-only) on port 3100,
 * imports the legacy site into the test database (project `setup`) and then runs the `visual` project.
 * Run it with `npm run test:visual`; the difference images and `summary.json` land in `test-results/visual/`.
 */
export default defineConfig({
  testDir: './tests/visual',
  testMatch: /.*\.(setup|visual\.spec)\.ts/,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: 1,
  fullyParallel: false,
  reporter: [['list']],
  timeout: 120_000,
  use: {
    locale: 'th-TH',
  },
  projects: [
    { name: 'setup', testMatch: /import\.setup\.ts/, timeout: 900_000 },
    {
      name: 'visual',
      testMatch: /.*\.visual\.spec\.ts/,
      dependencies: ['setup'],
      use: { ...devices['Desktop Chrome'], channel: 'chromium', deviceScaleFactor: 1 },
    },
  ],
  webServer: [
    {
      command: 'npm run build && npm run start',
      reuseExistingServer: false,
      // `/` answers 404 while the database has no root book, so wait on an URL that always answers 200.
      url: 'http://localhost:3000/api/users/me',
      // A production build of the whole app comes first.
      timeout: 600_000,
    },
    {
      command: 'npx tsx tests/visual/legacyServer.ts --root .. --port 3100',
      reuseExistingServer: false,
      url: 'http://localhost:3100/',
    },
  ],
})
