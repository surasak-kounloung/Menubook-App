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

  test('the switch has a fixed name and carries its state only in aria-checked', async ({ page }) => {
    const second = page.getByRole('switch', { name: 'แสดงสไลด์ 2', exact: true })
    await expect(second).toHaveAttribute('aria-checked', 'false')
    await second.click()
    await expect(second).toHaveAttribute('aria-checked', 'true')
  })

  test('the grid shows four cards a row at 1280px with the nav open', async ({ page }) => {
    fx = await seedSlideCardFixtures({ slideCount: 5 })
    await page.setViewportSize({ width: 1280, height: 800 })
    // The re-seed deleted the user of the beforeEach login.
    await loginAs(page, fx.adminEmail, fx.password)
    await openSlidePage(page, fx.slidePageId)
    // Payload closes its nav by default below its large breakpoint; open it with its own toggler.
    const navOpen = page.locator('.template-default--nav-open')
    if ((await navOpen.count()) === 0) await page.locator('button.nav-toggler').first().click()
    await expect(navOpen).toHaveCount(1)
    await expect(page.locator('.slide-card')).toHaveCount(5)

    // Payload animates the content to its narrower width: count only once the grid has made room for the nav
    // and stopped changing size.
    const navWidth = (await page.locator('.nav').boundingBox())!.width
    let previous = -1
    await expect
      .poll(
        async () => {
          const width = (await page.locator('.slide-cards__grid').boundingBox())!.width
          const settled = width === previous && width <= 1280 - navWidth
          previous = width
          return settled
        },
        { intervals: [200] },
      )
      .toBe(true)
    const firstRow = await page.locator('.slide-card').evaluateAll((cards) => {
      const tops = cards.map((card) => Math.round(card.getBoundingClientRect().top))
      return tops.filter((top) => top === tops[0]).length
    })
    expect(firstRow).toBe(4)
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
