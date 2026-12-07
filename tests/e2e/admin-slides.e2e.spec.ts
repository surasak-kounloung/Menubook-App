import { test, expect, type Page } from '@playwright/test'

import { loginAs, readSlides, saveDocument, seedSlideCardFixtures, waitForHydration } from '../helpers/e2e'

async function openSlidePage(page: Page, id: number | string): Promise<void> {
  await page.goto(`/admin/collections/slide-pages/${id}`)
  await waitForHydration(page, '.slide-cards')
}

test.describe('Slide cards', () => {
  let fx: Awaited<ReturnType<typeof seedSlideCardFixtures>>

  test.beforeEach(async ({ page }) => {
    fx = await seedSlideCardFixtures()
    await loginAs(page, fx.adminEmail, fx.password)
    await openSlidePage(page, fx.slidePageId)
  })

  test('cards show number, image, filename, state and the summary', async ({ page }) => {
    await expect(page.locator('.slide-card')).toHaveCount(3)
    await expect(page.locator('.slide-cards__summary')).toHaveText('3 สไลด์ · ซ่อน 1 · กำลังแก้ภาษาไทย')
    const second = page.locator('.slide-card').nth(1)
    await expect(second.locator('.slide-card__number')).toHaveText('2')
    await expect(second.locator('.slide-card__filename')).toHaveAttribute('title', fx.media[1].filename!)
    await expect(second.locator('.slide-card__hidden')).toHaveText('ซ่อนอยู่')
    await expect(second.locator('.slide-card__switch')).toHaveAttribute('aria-checked', 'false')
    await expect(second.locator('.slide-card__links')).toHaveText('ลิงก์ 1')
    await expect(page.locator('.slide-card').first().locator('.slide-card__image')).toHaveAttribute('src', /^\/media\//)
  })

  test('the switch changes nothing until saved, then saves the state', async ({ page }) => {
    await page.locator('.slide-card').nth(1).locator('.slide-card__switch').click()
    await expect(page.locator('.slide-cards__summary')).toHaveText('3 สไลด์ · กำลังแก้ภาษาไทย')
    expect((await readSlides(fx.slidePageId, 'th')).map((s) => s.visible)).toEqual([true, false, true])
    await saveDocument(page)
    expect((await readSlides(fx.slidePageId, 'th')).map((s) => s.visible)).toEqual([true, true, true])
  })

  test("the list view is Payload's array with the old row labels, and switching back keeps the cards", async ({ page }) => {
    await page.getByRole('button', { name: 'แบบรายการ (ละเอียด)' }).click()
    await expect(page.locator('.slide-card')).toHaveCount(0)
    await expect(page.locator('span').getByText(fx.media[0].filename!, { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'แบบการ์ด' }).click()
    await expect(page.locator('.slide-card')).toHaveCount(3)
  })

  test('twelve cards load their images with one media request', async ({ page }) => {
    fx = await seedSlideCardFixtures({ slideCount: 12 })
    // The re-seed deleted the user of the beforeEach login.
    await loginAs(page, fx.adminEmail, fx.password)
    const media: string[] = []
    page.on('request', (r) => {
      if (new URL(r.url()).pathname.startsWith('/api/media')) media.push(r.url())
    })
    await page.goto(`/admin/collections/slide-pages/${fx.slidePageId}`)
    await expect(page.locator('.slide-card')).toHaveCount(12)
    await expect(page.locator('.slide-card__image[src]')).toHaveCount(12)
    expect(media.filter((u) => /\/api\/media\/\d+/.test(u))).toEqual([])
    expect(media.filter((u) => u.includes('where[id][in]') || u.includes('where%5Bid%5D%5Bin%5D'))).toHaveLength(1)
  })
})
