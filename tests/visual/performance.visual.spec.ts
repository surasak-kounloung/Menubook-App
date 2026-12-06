import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { expect, test } from '@playwright/test'

import { APP_ORIGIN } from './capture'
import { VISUAL_DIR } from './compare'

const MAX_SLIDE_IMAGES = 3
const MAX_BYTES = 1_500_000

test('the promotion page loads at most three slide images and 1.5 MB untouched', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1200, height: 1000 } })
  // Like the capture pages: nothing that does not go to localhost is ever requested.
  await context.route((url) => url.hostname !== 'localhost', (route) => route.abort('blockedbyclient'))
  const page = await context.newPage()
  const requested: string[] = []
  const bodies: Promise<number>[] = []
  page.on('request', (request) => requested.push(request.url()))
  page.on('response', (response) => {
    bodies.push(response.body().then((body) => body.length, () => 0))
  })

  await page.goto(`${APP_ORIGIN}/promotion/`)
  await page.waitForLoadState('networkidle')

  // The picture each slide asks for: the address the browser chose from `src` and `srcset`.
  const slideImages = await page.locator('.promotion-item img').evaluateAll((images) =>
    images.map((image) => ({ src: (image as HTMLImageElement).currentSrc || image.getAttribute('src') || '', declared: image.getAttribute('src') ?? '' })),
  )
  const slideUrls = new Set(
    slideImages.flatMap((image) => [image.src, image.declared ? new URL(image.declared, page.url()).href : '']).filter((url) => url !== ''),
  )
  const slideRequests = new Set(requested.filter((url) => slideUrls.has(url)))
  const totalBytes = (await Promise.all(bodies)).reduce((sum, size) => sum + size, 0)

  const figures = { slides: slideImages.length, slideImagesRequested: slideRequests.size, requests: requested.length, totalBytes }
  console.log(`Promotion page first load: ${JSON.stringify(figures)}`)
  mkdirSync(VISUAL_DIR, { recursive: true })
  writeFileSync(path.join(VISUAL_DIR, 'performance.json'), JSON.stringify({ ...figures, requestedSlideImages: [...slideRequests] }, null, 2))
  await context.close()

  expect(slideRequests.size, 'slide images requested').toBeLessThanOrEqual(MAX_SLIDE_IMAGES)
  expect(totalBytes, 'bytes of all response bodies').toBeLessThan(MAX_BYTES)
})
