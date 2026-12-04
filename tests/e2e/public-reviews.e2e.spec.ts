import { expect, test, type Page } from '@playwright/test'

import { pickImage } from '@/lib/mediaUrl'

import { seedPublicFixtures, waitForHydration } from '../helpers/e2e'
import type { SeededSite } from '../helpers/publicSite'

let site: SeededSite
test.beforeAll(async ({}, testInfo) => {
  testInfo.setTimeout(180_000)
  site = await seedPublicFixtures()
})
const shown = (page: Page) => page.locator('.review-beforeafter-list .review-beforeafter-item:visible')
const chips = (page: Page) => page.locator('.review-beforeafter-tags-filter-wrapper .review-beforeafter-tags-filter')
const loader = (page: Page) => page.locator('.loading-ajax')
const panel = (page: Page) => page.locator('.review-beforeafter-filter-content')
const check = async (page: Page, label: string) => {
  // The legacy panel slides in over 0.8s.
  await expect(panel(page)).toHaveCSS('transform', 'none')
  await page.locator('.review-beforeafter-filter-item', { hasText: label }).locator('input').check({ force: true })
}
const hydrated = (page: Page, selector: string) => waitForHydration(page, selector)
const waitLoaded = (page: Page) => expect(loader(page)).not.toHaveClass(/\bactive\b/, { timeout: 3_000 })

test('reviews: heading, visible cards in order, hidden review left out, lazy card images with sizes', async ({ page }) => {
  await page.goto('/reviews/')
  await expect(page.locator('.review-beforeafter-title')).toHaveText('รีวิว จากผู้รับบริการจริง')
  await expect(shown(page)).toHaveCount(5)
  await expect(shown(page).nth(0)).toHaveClass(/\bfiller-undereye\b/)
  const img = shown(page).nth(0).locator('.review-beforeafter-item-img img')
  await expect(img).toHaveAttribute('src', pickImage(site.media['card-1.jpg'], 'card')?.url ?? '')
  await expect(img).toHaveAttribute('loading', 'lazy')
  await expect(img).toHaveAttribute('width', /\d+/)
  await expect(img).toHaveAttribute('height', /\d+/)
})

test('reviews: the filter button opens and closes the panel and locks page scrolling', async ({ page }) => {
  await page.goto('/reviews/')
  await hydrated(page, '.review-beforeafter-bth-filter')
  await page.click('.review-beforeafter-bth-filter')
  await expect(panel(page)).toHaveClass(/\bactive\b/)
  await expect(page.locator('html')).toHaveClass(/\bpopup-open\b/)
  await expect(page.locator('body')).toHaveClass(/\bpopup-open\b/)
  await page.click('.review-beforeafter-bth-filter')
  await expect(panel(page)).not.toHaveClass(/\bactive\b/)
  await expect(page.locator('html')).not.toHaveClass(/\bpopup-open\b/)
})

test('reviews: the panel lists the groups of the page, two columns where set', async ({ page }) => {
  await page.goto('/reviews/')
  await expect(page.locator('.review-beforeafter-filter-label')).toHaveText(['โปรแกรมฉีดฟิลเลอร์', 'โปรแกรมฉีดโบท็อกซ์'])
  await expect(page.locator('.review-beforeafter-filter-list').nth(0)).toHaveClass(/\btwo-column\b/)
  await expect(page.locator('.review-beforeafter-filter-checkbox span')).toHaveText(['ฟิลเลอร์ใต้ตา', 'ฟิลเลอร์ขมับ', 'โบท็อกซ์ลดกราม'])
})

test('reviews: a group label folds and unfolds its options', async ({ page }) => {
  await page.goto('/reviews/')
  await hydrated(page, '.review-beforeafter-bth-filter')
  await page.click('.review-beforeafter-bth-filter')
  const label = page.locator('.review-beforeafter-filter-label').nth(0)
  await label.click()
  await expect(label).toHaveClass(/\bhide-option\b/)
  await expect(page.locator('.review-beforeafter-filter-list').nth(0)).toBeHidden({ timeout: 2_000 })
  await label.click()
  await expect(label).not.toHaveClass(/\bhide-option\b/)
  await expect(page.locator('.review-beforeafter-filter-list').nth(0)).toBeVisible({ timeout: 2_000 })
})

test('reviews: OK shows the loader, chips at once, then the reviews of any chosen category', async ({ page }) => {
  await page.goto('/reviews/')
  await hydrated(page, '.review-beforeafter-bth-filter')
  await page.click('.review-beforeafter-bth-filter')
  await check(page, 'ฟิลเลอร์ใต้ตา')
  await check(page, 'โบท็อกซ์ลดกราม')
  await page.click('#btn-filter')
  await expect(loader(page)).toHaveClass(/\bactive\b/)
  await expect(panel(page)).not.toHaveClass(/\bactive\b/)
  await expect(chips(page)).toHaveText(['ฟิลเลอร์ใต้ตา', 'โบท็อกซ์ลดกราม'])
  await expect(shown(page)).toHaveCount(5)
  await waitLoaded(page)
  await expect(shown(page).locator('.review-beforeafter-item-tag')).toHaveText(['ฟิลเลอร์ใต้ตา', 'โบท็อกซ์ลดกรามปรับรูปหน้า', 'Filler ใต้ตา'])
})

test('reviews: Clear resets everything after the loader', async ({ page }) => {
  await page.goto('/reviews/')
  await hydrated(page, '.review-beforeafter-bth-filter')
  await page.click('.review-beforeafter-bth-filter')
  await check(page, 'ฟิลเลอร์ขมับ')
  await page.click('#btn-filter')
  await waitLoaded(page)
  await expect(shown(page)).toHaveCount(1)
  await page.click('.review-beforeafter-bth-filter')
  await page.click('#btn-clear')
  await expect(loader(page)).toHaveClass(/\bactive\b/)
  await waitLoaded(page)
  await expect(shown(page)).toHaveCount(5)
  await expect(chips(page)).toHaveCount(0)
  await expect(page.locator('.review-beforeafter-filter-input:checked')).toHaveCount(0)
})

test('reviews: search matches card labels as plain text, ignoring case, and replaces the filter', async ({ page }) => {
  await page.goto('/reviews/')
  await hydrated(page, '.review-beforeafter-bth-filter')
  await page.click('.review-beforeafter-bth-filter')
  await check(page, 'ฟิลเลอร์ใต้ตา')
  await page.click('#btn-filter')
  await waitLoaded(page)
  await page.fill('.review-beforeafter-search', '(c++')
  await page.press('.review-beforeafter-search', 'Enter')
  await expect(chips(page)).toHaveText(['ค้นหา: (c++'])
  await expect(page.locator('.review-beforeafter-filter-input:checked')).toHaveCount(0)
  await waitLoaded(page)
  await expect(shown(page).locator('.review-beforeafter-item-tag')).toHaveText(['ฟิลเลอร์ขมับ (C++)'])
  await page.fill('.review-beforeafter-search', 'filler')
  await page.click('.review-beforeafter-search-btn')
  await waitLoaded(page)
  await expect(shown(page).locator('.review-beforeafter-item-tag')).toHaveText(['Filler ใต้ตา'])
})

test('reviews: an empty result says so at once', async ({ page }) => {
  await page.goto('/reviews/')
  await hydrated(page, '.review-beforeafter-search')
  await page.fill('.review-beforeafter-search', 'zzz')
  await page.press('.review-beforeafter-search', 'Enter')
  await expect(page.locator('.review-beforeafter-tags-filter.search-text')).toHaveText('ไม่พบรีวิวที่ค้นหา')
  await expect(loader(page)).toHaveClass(/\bactive\b/)
  await waitLoaded(page)
  await expect(shown(page)).toHaveCount(0)
})

test('reviews: an empty search shows every review and no chip', async ({ page }) => {
  await page.goto('/reviews/')
  await hydrated(page, '.review-beforeafter-search')
  await page.fill('.review-beforeafter-search', 'filler')
  await page.press('.review-beforeafter-search', 'Enter')
  await waitLoaded(page)
  await page.fill('.review-beforeafter-search', '')
  await page.press('.review-beforeafter-search', 'Enter')
  await waitLoaded(page)
  await expect(shown(page)).toHaveCount(5)
  await expect(chips(page)).toHaveCount(0)
})

test('reviews: the English page uses the English texts', async ({ page }) => {
  await page.goto('/en/reviews/')
  await hydrated(page, '.review-beforeafter-search')
  await expect(page.locator('#btn-clear')).toHaveText('Clear')
  await expect(page.locator('#btn-filter')).toHaveText('Submit')
  await page.fill('.review-beforeafter-search', 'zzz')
  await page.press('.review-beforeafter-search', 'Enter')
  await expect(page.locator('.review-beforeafter-tags-filter.search-text')).toHaveText('No reviews found')
  await waitLoaded(page)
  await page.fill('.review-beforeafter-search', 'temple')
  await page.press('.review-beforeafter-search', 'Enter')
  await expect(chips(page)).toHaveText(['Search: temple'])
})

test('reviews: the popup opens from the card or its button, loads its image only then, and closes', async ({ page }) => {
  const requested = new Set<string>()
  page.on('request', (request) => requested.add(new URL(request.url()).pathname))
  // The 1040x1040 fixture popup at the CSS's 1100px width is taller than the default 720px viewport.
  await page.setViewportSize({ width: 1280, height: 1400 })
  const popupUrl = pickImage(site.media['popup-1.jpg'], 'slide')?.url ?? ''
  await page.goto('/reviews/')
  await hydrated(page, '.review-beforeafter-btn')
  await page.waitForLoadState('networkidle')
  expect(requested.has(popupUrl)).toBe(false)
  await shown(page).nth(0).locator('.review-beforeafter-btn').click()
  const popup = page.locator('.review-beforeafter-popup')
  await expect(popup).toHaveClass(/\bis-open\b/)
  await expect(page.locator('html')).toHaveClass(/\bpopup-open\b/)
  await expect(popup.locator('.review-beforeafter-popup-img img')).toHaveAttribute('src', popupUrl)
  await page.click('.review-beforeafter-popup-close-btn')
  await expect(popup).not.toHaveClass(/\bis-open\b/)
  await expect(page.locator('html')).not.toHaveClass(/\bpopup-open\b/)
  await shown(page).nth(1).locator('.review-beforeafter-item-img img').click()
  await expect(popup.locator('.review-beforeafter-popup-img img')).toHaveAttribute('src', pickImage(site.media['card-2.jpg'], 'slide')?.url ?? '')
  await page.mouse.click(5, 5)
  await expect(popup).not.toHaveClass(/\bis-open\b/)
})

test('reviews: tapping the list closes an open panel', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/reviews/')
  await hydrated(page, '.review-beforeafter-bth-filter')
  await page.click('.review-beforeafter-bth-filter')
  await expect(panel(page)).toHaveClass(/\bactive\b/)
  const box = await page.locator('.review-beforeafter-list').boundingBox()
  if (!box) throw new Error('no list box')
  await page.mouse.click(box.x + box.width - 20, box.y + 10)
  await expect(panel(page)).not.toHaveClass(/\bactive\b/)
})
