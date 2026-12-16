import { test, expect, type Page } from '@playwright/test'

import { loginAs, saveDocument, waitForHydration } from '../helpers/e2e'
import { makeImage, uploadImage } from '../helpers/images'
import { createBook, createUser, getTestPayload, resetDb, TEST_PASSWORD } from '../helpers/testPayload'

/** The languages a review shows in, as stored. */
async function storedShowIn(id: number | string): Promise<string[] | null | undefined> {
  return (await (await getTestPayload()).findByID({ collection: 'reviews', id, depth: 0, overrideAccess: true })).showIn
}

async function openReview(page: Page, id: number | string): Promise<void> {
  await page.goto(`/vsq-backoffice/collections/reviews/${id}`)
  await waitForHydration(page, '.show-in-field input[type="checkbox"]')
}

test.describe('Review languages', () => {
  let reviewIds: Array<number | string>

  test.beforeEach(async ({ page }) => {
    const payload = await getTestPayload()
    await resetDb(payload)
    const admin = await createUser(payload, 'admin', 'admin-reviews-e2e@test.local')
    const main = await createBook(payload, 'main', { isRoot: true })
    const card = await uploadImage(payload, 'card.jpg', await makeImage({ width: 700, height: 700, format: 'jpeg' }), 'image/jpeg')
    reviewIds = []
    for (const [alt, showIn] of [
      ['รีวิวทุกภาษา', undefined],
      ['รีวิวไทยกับจีน', ['th', 'cn']],
      ['รีวิวที่ซ่อน', []],
    ] as const) {
      const data = { book: main.id, cardImage: card.id, alt, ...(showIn ? { showIn: [...showIn] } : {}) }
      reviewIds.push((await payload.create({ collection: 'reviews', locale: 'th', data, overrideAccess: true })).id)
    }
    await loginAs(page, admin.email, TEST_PASSWORD)
  })

  test('the languages are ticked in one place, all three for a new review', async ({ page }) => {
    await page.goto('/vsq-backoffice/collections/reviews/create')
    await waitForHydration(page, '.show-in-field input[type="checkbox"]')
    const group = page.getByRole('group', { name: 'ภาษาที่แสดงผล' })
    for (const name of ['ไทย', 'English', '中文']) await expect(group.getByRole('checkbox', { name })).toBeChecked()
    await expect(page.getByRole('checkbox', { name: 'แสดง', exact: true })).toHaveCount(0)
  })

  test('unticking a language saves it for the review in every language, and ticking it back keeps the order', async ({ page }) => {
    await openReview(page, reviewIds[0])
    const english = page.getByRole('group', { name: 'ภาษาที่แสดงผล' }).getByRole('checkbox', { name: 'English' })
    await english.uncheck()
    await saveDocument(page)
    expect(await storedShowIn(reviewIds[0])).toEqual(['th', 'cn'])

    await english.check()
    await saveDocument(page)
    expect(await storedShowIn(reviewIds[0])).toEqual(['th', 'en', 'cn'])
  })

  test('the same ticks show whatever language is being edited', async ({ page }) => {
    await page.goto(`/vsq-backoffice/collections/reviews/${reviewIds[1]}?locale=en`)
    await waitForHydration(page, '.show-in-field input[type="checkbox"]')
    const group = page.getByRole('group', { name: 'ภาษาที่แสดงผล' })
    await expect(group.getByRole('checkbox', { name: 'ไทย' })).toBeChecked()
    await expect(group.getByRole('checkbox', { name: 'English' })).not.toBeChecked()
    await expect(group.getByRole('checkbox', { name: '中文' })).toBeChecked()
  })

  test('the review list has a column of the languages each review shows in', async ({ page }) => {
    await page.goto('/vsq-backoffice/collections/reviews')
    await expect(page.locator('thead th').filter({ hasText: 'ภาษาที่แสดงผล' })).toHaveCount(1)
    const cellOf = (alt: string) => page.locator('tbody tr').filter({ hasText: alt }).locator('.cell-showIn')
    await expect(cellOf('รีวิวทุกภาษา')).toHaveText('ไทย, English, 中文')
    await expect(cellOf('รีวิวไทยกับจีน')).toHaveText('ไทย, 中文')
    await expect(cellOf('รีวิวที่ซ่อน')).toHaveText('ไม่แสดง')
  })
})
