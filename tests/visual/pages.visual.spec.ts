import path from 'node:path'

import { expect, test } from '@playwright/test'

import { APP_ORIGIN, LEGACY_ORIGIN, WIDTHS, advance, newAppContext, openForCapture, settle, shootAndCompare } from './capture'
import { legacyUrlPaths } from '@/cli/checkSite'

const URL_PATHS = legacyUrlPaths(path.resolve('..'))
const hasWordPressImages = Boolean(process.env.WP_UPLOADS_DIR)
/** The main book's reviews pages show images that exist only on the WordPress server (`WP_UPLOADS_DIR`). */
const NEEDS_WORDPRESS_IMAGES = new Set(['/reviews/', '/en/reviews/', '/cn/reviews/'])

test('the app answers 200 for every legacy path', async ({ request }) => {
  const failures: string[] = []
  for (const urlPath of URL_PATHS) {
    const response = await request.get(APP_ORIGIN + urlPath)
    if (response.status() !== 200) failures.push(`${urlPath} answered ${response.status()}`)
  }
  expect(failures).toEqual([])
})

for (const urlPath of URL_PATHS) {
  for (const width of WIDTHS) {
    test(`${urlPath} at ${width}px looks like the legacy page`, async ({ page, browser }) => {
      test.skip(
        NEEDS_WORDPRESS_IMAGES.has(urlPath) && !hasWordPressImages,
        'its images exist only on the WordPress server; set WP_UPLOADS_DIR to a copy of its wp-content/uploads folder',
      )
      const appContext = await newAppContext(browser)
      const appPage = await appContext.newPage()
      const outside: string[] = []
      appPage.on('request', (request) => {
        if (!request.url().startsWith('data:') && new URL(request.url()).origin !== APP_ORIGIN) outside.push(request.url())
      })

      await openForCapture(page, LEGACY_ORIGIN, urlPath, width)
      await openForCapture(appPage, APP_ORIGIN, urlPath, width)
      await advance(page, 500)
      await advance(appPage, 500)
      await settle(page)
      await settle(appPage)

      const pair = await shootAndCompare(page, appPage, urlPath, width)
      expect.soft(outside, 'requests of the app page that do not go to localhost:3000').toEqual([])
      expect.soft(pair.sameSize, `page height differs; diff image ${pair.diffImage}`).toBe(true)
      expect.soft(pair.ratio, `different pixels; diff image ${pair.diffImage}`).toBeLessThanOrEqual(pair.maxRatio)
      await appContext.close()
    })
  }
}
