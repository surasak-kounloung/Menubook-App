import { test, expect, type Page } from '@playwright/test'

import { APPEND_REVIEW } from '@/lib/reviewOrder'

import { loginAs, waitForHydration } from '../helpers/e2e'
import { makeImage, uploadImage } from '../helpers/images'
import { createBook, createUser, getTestPayload, resetDb, TEST_PASSWORD } from '../helpers/testPayload'

/**
 * The list columns that show another document (a card image, the categories, the book) must show it in every row,
 * every time. Payload's own cell fetches it only after an IntersectionObserver has reported the row on screen, and it
 * trusts the first report of a batch: a row whose last report still says "below the screen" (a fast scroll, a busy
 * page) kept showing "<ไม่มี …>" until the page was reloaded.
 */

const REVIEW_COUNT = 30

// Like the observer of a busy page: it reports every row once, as below the screen, and never again.
const STALE_OBSERVER = `
  window.IntersectionObserver = class {
    constructor(callback) { this.callback = callback }
    observe(target) {
      setTimeout(() => {
        const rect = target.getBoundingClientRect()
        const below = { top: window.innerHeight + 100, bottom: window.innerHeight + 100 + rect.height, left: rect.left, right: rect.right, width: rect.width, height: rect.height, x: rect.left, y: window.innerHeight + 100 }
        this.callback([{ target, isIntersecting: false, intersectionRatio: 0, boundingClientRect: below, intersectionRect: { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0, x: 0, y: 0 }, rootBounds: null, time: performance.now() }], this)
      }, 0)
    }
    unobserve() {}
    disconnect() {}
    takeRecords() { return [] }
  }
`

let reviewIds: number[]
let adminEmail: string

test.beforeEach(async ({ page }) => {
  const payload = await getTestPayload()
  await resetDb(payload)
  const admin = await createUser(payload, 'admin', 'admin-list-cells-e2e@test.local')
  adminEmail = admin.email
  const main = await createBook(payload, 'main', { isRoot: true })
  const categories: number[] = []
  for (const code of ['filler', 'botox']) {
    const category = await payload.create({ collection: 'review-categories', locale: 'th', data: { book: main.id, code, label: `หมวด ${code}` }, overrideAccess: true })
    categories.push(category.id)
  }
  reviewIds = []
  for (let n = 1; n <= REVIEW_COUNT; n++) {
    const card = await uploadImage(payload, `card-${n}.jpg`, await makeImage({ width: 120, height: 120, format: 'jpeg', seed: n }), 'image/jpeg')
    const review = await payload.create({
      collection: 'reviews',
      locale: 'th',
      data: { book: main.id, cardImage: card.id, alt: `รีวิว ${n}`, categories: n % 2 === 0 ? categories : [categories[0]] },
      context: { [APPEND_REVIEW]: true },
      overrideAccess: true,
    })
    reviewIds.push(review.id)
  }
  await loginAs(page, adminEmail, TEST_PASSWORD)
})

const rows = (page: Page) => page.locator('table tbody tr')

/** Every row shows its card image's file name and its categories' names: nothing "<ไม่มี …>", nothing still loading. */
async function expectEveryRowLoaded(page: Page): Promise<void> {
  await expect(rows(page)).toHaveCount(REVIEW_COUNT)
  await expect(page.locator('table tbody .file__filename')).toHaveCount(REVIEW_COUNT)
  await expect(page.locator('table tbody')).not.toContainText('<ไม่มี')
  await expect(page.locator('table tbody')).not.toContainText('กำลังโหลด')
  // Sorted by display order: review 30 has both categories, review 29 only the first.
  await expect(rows(page).last()).toContainText('หมวด filler, หมวด botox')
  await expect(rows(page).nth(REVIEW_COUNT - 2)).toContainText('หมวด filler')
  await expect(rows(page).nth(REVIEW_COUNT - 2)).not.toContainText('หมวด botox')
}

test('every row of the reviews list shows its card image and categories without scrolling to it', async ({ page }) => {
  await page.goto('/vsq-backoffice/collections/reviews?limit=50&sort=_order')
  await expectEveryRowLoaded(page)
  // Nothing was scrolled: the last rows are still below the screen.
  expect(await page.evaluate(() => document.scrollingElement!.scrollTop)).toBe(0)
})

test('rows still load when the browser last reported them below the screen', async ({ page }) => {
  await page.addInitScript(STALE_OBSERVER)
  await page.goto('/vsq-backoffice/collections/reviews?limit=50&sort=_order')
  await expectEveryRowLoaded(page)
})

test('rows load again after moving between list pages inside the back office', async ({ page }) => {
  await page.addInitScript(STALE_OBSERVER)
  await page.goto('/vsq-backoffice/collections/reviews?limit=10&sort=_order')
  await waitForHydration(page, '.paginator__page')
  await page.locator('.paginator__page').filter({ hasText: '2' }).first().click()
  // Payload changes the page in place (no new document), so wait on the address and the rows, not on a load event.
  await expect(page).toHaveURL(/page=2/)
  await expect(rows(page).first()).toContainText('รีวิว 11')
  await expect(rows(page)).toHaveCount(10)
  await expect(page.locator('table tbody .file__filename')).toHaveCount(10)
  await expect(page.locator('table tbody')).not.toContainText('<ไม่มี')
})

test('the card image is still the link to the review', async ({ page }) => {
  await page.goto('/vsq-backoffice/collections/reviews?limit=50&sort=_order')
  const firstCell = rows(page).first().locator('td').filter({ has: page.locator('.file__filename') })
  await expect(firstCell.locator('a')).toHaveAttribute('href', `/vsq-backoffice/collections/reviews/${reviewIds[0]}`)
  await firstCell.locator('a').click()
  await page.waitForURL(new RegExp(`/collections/reviews/${reviewIds[0]}$`))
})

test('a review without categories still says it has none', async ({ page }) => {
  const payload = await getTestPayload()
  await payload.update({ collection: 'reviews', id: reviewIds[0], data: { categories: [] }, overrideAccess: true, context: { skipRevalidate: true } })
  await page.goto('/vsq-backoffice/collections/reviews?limit=50&sort=_order')
  await expect(rows(page).first()).toContainText('<ไม่มี หมวด>')
  await expect(page.locator('table tbody .file__filename')).toHaveCount(REVIEW_COUNT)
})

test('other lists show their book in every row too', async ({ page }) => {
  const payload = await getTestPayload()
  const book = await createBook(payload, 'picolaser')
  for (let n = 1; n <= 25; n++) {
    await payload.create({ collection: 'review-categories', locale: 'th', data: { book: book.id, code: `code-${n}`, label: `หมวดพิโค ${n}` }, overrideAccess: true })
  }
  await page.addInitScript(STALE_OBSERVER)
  await page.goto('/vsq-backoffice/collections/review-categories?limit=50&where[book][equals]=' + book.id)
  await expect(rows(page)).toHaveCount(25)
  await expect(page.locator('table tbody')).not.toContainText('<ไม่มี')
  await expect(page.locator('table tbody')).not.toContainText('กำลังโหลด')
  for (const row of await rows(page).all()) await expect(row).toContainText('picolaser')
})
