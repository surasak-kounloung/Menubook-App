import { readFile } from 'node:fs/promises'
import path from 'node:path'

import { devices, type Browser, type BrowserContext, type Page } from '@playwright/test'

import { allowedRatio } from './allowed'
import { compareShots, diffFileFor, MAX_DIFF_RATIO, recordPair, type PairRecord } from './compare'

export const LEGACY_ORIGIN = 'http://localhost:3100'
export const APP_ORIGIN = 'http://localhost:3000'
export const WIDTHS = [1440, 810, 390] as const

const WP_UPLOADS = /^https:\/\/[^/]+\/wp-content\/uploads\/(.+?)(?:[?#].*)?$/
const MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
}

/** The file of a WordPress upload URL inside `WP_UPLOADS_DIR`, or null when the path would leave the folder. */
function uploadFile(uploadsDir: string, url: string): string | null {
  const match = WP_UPLOADS.exec(url)
  if (!match) return null
  let relative: string
  try {
    relative = decodeURIComponent(match[1])
  } catch {
    return null
  }
  const root = path.resolve(uploadsDir)
  const file = path.resolve(root, relative)
  return file.startsWith(root + path.sep) ? file : null
}

/**
 * Sets the viewport (height 1000) and a fake clock before the page opens, then opens `origin + urlPath`.
 * Every request that does not go to localhost is blocked, so nothing is ever fetched from the real hosts. The one
 * exception is `https://www.example.com/wp-content/uploads/*` when `WP_UPLOADS_DIR` is set: the old reviews
 * pages show images that exist only on the WordPress server, and those requests are answered from that folder.
 */
export async function openForCapture(page: Page, origin: string, urlPath: string, width: number): Promise<void> {
  await page.setViewportSize({ width, height: 1000 })
  await page.clock.install()
  const uploadsDir = process.env.WP_UPLOADS_DIR
  await page.route(
    (url) => url.hostname !== 'localhost',
    async (route) => {
      const url = route.request().url()
      const file = uploadsDir ? uploadFile(uploadsDir, url) : null
      if (file) {
        try {
          await route.fulfill({ body: await readFile(file), contentType: MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream' })
          return
        } catch {
          await route.fulfill({ status: 404 })
          return
        }
      }
      await route.abort('blockedbyclient')
    },
  )
  // `clock.install()` alone leaves the fake clock running in real time, so an autoplaying banner would move during
  // capture, and how far depends on how long the page took to load. Pausing before the page opens stops every timer
  // of the page from the start; `advance` then moves time forward on purpose.
  await page.clock.pauseAt(new Date(Date.now() + 1000))
  await page.goto(origin + urlPath, { waitUntil: 'load' })
}

/**
 * A context of its own for the app page. The fake clock belongs to the browser context, so two pages in one context
 * would share it: waiting on one page would move time on the other. Same options as the `visual` project.
 */
export function newAppContext(browser: Browser): Promise<BrowserContext> {
  return browser.newContext({ ...devices['Desktop Chrome'], locale: 'th-TH', deviceScaleFactor: 1 })
}

/** Waits `ms` of real time, then moves the paused page clock `ms` forward, so timers, transitions and slides finish. */
export async function advance(page: Page, ms: number): Promise<void> {
  await page.waitForTimeout(ms)
  await page.clock.runFor(ms)
}

/**
 * Waits 1500 ms of real time, after `advance`, so that CSS transitions end. CSS transitions and `transitionend` run on
 * real time, which the paused page clock cannot move: the legacy Isotope hides a card with a 0.4 s transition and sets
 * `display: none` only when `transitionend` fires.
 */
export async function finishTransitions(page: Page): Promise<void> {
  await page.waitForTimeout(1500)
}

/** Turns off every CSS transition and animation of the page, so that nothing moves while it is shot. */
export async function disableAnimations(page: Page): Promise<void> {
  await page.addStyleTag({
    content: '*, *::before, *::after { transition: none !important; animation: none !important; caret-color: transparent !important; }',
  })
}

/** Turns off animation, loads every image and waits for the fonts, so the page is still when it is shot. */
export async function settle(page: Page): Promise<void> {
  await disableAnimations(page)
  await page.evaluate(async () => {
    document.querySelectorAll('img[loading=lazy]').forEach((img) => img.setAttribute('loading', 'eager'))
    await document.fonts.ready
    const pending = Array.from(document.images)
      .filter((img) => img.getAttribute('src') && !img.complete)
      .map(
        (img) =>
          new Promise<void>((resolve) => {
            img.addEventListener('load', () => resolve(), { once: true })
            img.addEventListener('error', () => resolve(), { once: true })
          }),
      )
    await Promise.all(pending)
  })
}

/**
 * A full-page PNG without animation. The viewport is first grown to the whole page, so the shot fits it and Chromium
 * does not capture beyond the viewport: that capture can show the page a 1 x 1 viewport for a moment, and the app's
 * Embla carousels then re-measure 1-px slides and stay there (their resize observer restarts on the paused clock).
 */
export async function shoot(page: Page): Promise<Buffer> {
  const viewport = page.viewportSize()
  if (!viewport) throw new Error('shoot() needs a viewport size')
  // The height Playwright itself uses for a full-page shot.
  const height = await page.evaluate(() => {
    const { body, documentElement: html } = document
    return Math.max(body.scrollHeight, html.scrollHeight, body.offsetHeight, html.offsetHeight, body.clientHeight, html.clientHeight)
  })
  await page.setViewportSize({ width: viewport.width, height: Math.max(viewport.height, height) })
  try {
    return await page.screenshot({ fullPage: true, animations: 'disabled', caret: 'hide' })
  } finally {
    await page.setViewportSize(viewport)
  }
}

/** Shoots both pages, compares them, writes the difference image and adds the pair to summary.json. */
export async function shootAndCompare(legacy: Page, app: Page, urlPath: string, width: number, state?: string): Promise<PairRecord> {
  const [legacyShot, appShot] = [await shoot(legacy), await shoot(app)]
  const diffImage = diffFileFor(urlPath, width, state)
  const result = compareShots(legacyShot, appShot, diffImage)
  const maxRatio = allowedRatio(urlPath, width, state, MAX_DIFF_RATIO)
  const record: PairRecord = {
    name: [urlPath, state, width].filter((part) => part !== undefined).join(' '),
    urlPath,
    width,
    state,
    ratio: result.ratio,
    sameSize: result.sameSize,
    pixels: { width: result.width, height: result.height },
    maxRatio,
    passed: result.sameSize && result.ratio <= maxRatio,
    diffImage,
  }
  recordPair(record)
  return record
}
