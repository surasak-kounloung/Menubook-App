import path from 'node:path'

import { expect, test as setup } from '@playwright/test'

import { getTestPayload } from '../helpers/testPayload'
import { revalidatePublicCache } from '../helpers/e2e'
import { runImport } from '@/migration/import/runImport'
import { resetSummary } from './compare'

setup('import the legacy site into the test database', async () => {
  const payload = await getTestPayload()
  // The wipe is allowed for the test database only; `getTestPayload` already refuses any other.
  const report = await runImport(payload, {
    legacyRoot: path.resolve('..'),
    wpUploadsRoot: process.env.WP_UPLOADS_DIR ?? null,
    fresh: true,
    confirmWipe: 'menubook_test',
    dryRun: false,
  })
  expect(report.ok, JSON.stringify(report.issues)).toBe(true)
  expect(report.database).toBe('menubook_test')

  // The wipe keeps users, but the database may hold no admin for the cache endpoint; `revalidatePublicCache` creates one if it is missing.
  await revalidatePublicCache()
  resetSummary()
  console.log(
    `Imported: ${JSON.stringify(report.counts)}; skipped ${report.skipped.length}; missing legacy files ${report.missingLegacyFiles.length}; missing WordPress files ${report.missingWpFiles.length}`,
  )
})
