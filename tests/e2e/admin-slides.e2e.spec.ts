import { test, expect, type Page } from '@playwright/test'

import { loginAs, readSlides, SAVE_SUCCESS_TOAST, saveDocument, seedSlideCardFixtures, waitForHydration } from '../helpers/e2e'
import { getTestPayload } from '../helpers/testPayload'

async function openSlidePage(page: Page, id: number | string): Promise<void> {
  await page.goto(`/admin/collections/slide-pages/${id}`)
  await waitForHydration(page, '.slide-cards')
}

/**
 * Drags card `from` onto card `to` with the mouse: down on the middle of its image, then in 20 steps to just past the
 * middle of the target's image (Payload's sensor starts a drag after 5px), then up. The mouse does not scroll, so the
 * grid is scrolled into view first; both cards must fit on the screen together.
 */
async function dragCard(page: Page, from: number, to: number): Promise<void> {
  const cards = page.locator('.slide-card')
  await cards.nth(from).scrollIntoViewIfNeeded()
  await cards.nth(to).scrollIntoViewIfNeeded()
  const start = (await cards.nth(from).locator('.slide-card__media').boundingBox())!
  const end = (await cards.nth(to).locator('.slide-card__media').boundingBox())!
  const startX = start.x + start.width / 2
  const startY = start.y + start.height / 2
  const endX = end.x + end.width / 2 + Math.sign(end.x - start.x) * 10
  const endY = end.y + end.height / 2 + Math.sign(end.y - start.y) * 10
  await page.mouse.move(startX, startY)
  await page.mouse.down()
  await page.mouse.move(endX, endY, { steps: 20 })
  await page.mouse.up()
}

/** Opens the ⋯ menu of the card at `index` (0-based), whose name carries its 1-based number. */
async function openCardMenu(page: Page, index: number): Promise<void> {
  await page
    .locator('.slide-card')
    .nth(index)
    .getByRole('button', { name: `ตัวเลือกสไลด์ ${index + 1}`, exact: true })
    .click()
  await expect(page.getByRole('menu')).toBeVisible()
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

  test.describe('card actions', () => {
    // The seeded Thai image ids, in slide order.
    let m0: number, m1: number, m2: number
    test.beforeEach(() => {
      ;[m0, m1, m2] = fx.media.map((m) => m.id)
    })

    test('dragging a card reorders the slides on save', async ({ page }) => {
      await dragCard(page, 0, 2)
      await expect(page.locator('.slide-card').nth(2).locator('.slide-card__filename')).toHaveAttribute('title', fx.media[0].filename!)
      await saveDocument(page)
      const slides = await readSlides(fx.slidePageId, 'th')
      expect(slides.map((s) => s.image)).toEqual([m1, m2, m0])
      // A card-mode save keeps what the cards do not show: the slide that started second keeps its one link.
      expect(slides.map((s) => s.hotspots)).toEqual([1, 0, 0])
    })

    test('move to first, to last and to a position', async ({ page }) => {
      await openCardMenu(page, 2)
      await page.getByRole('menuitem', { name: 'ย้ายไปแรกสุด' }).click() // [m2, m0, m1]
      await openCardMenu(page, 0)
      await page.getByRole('menuitem', { name: 'ย้ายไปท้ายสุด' }).click() // [m0, m1, m2]
      await openCardMenu(page, 0)
      await page.getByRole('menuitem', { name: 'ย้ายไปลำดับที่…' }).click()
      await page.getByLabel('ลำดับใหม่').fill('5')
      await page.getByRole('button', { name: 'ย้าย' }).click()
      await expect(page.getByText('ใส่ตัวเลข 1–3')).toBeVisible()
      await page.getByLabel('ลำดับใหม่').fill('2')
      await page.getByRole('button', { name: 'ย้าย' }).click() // [m1, m0, m2]
      await saveDocument(page)
      const slides = await readSlides(fx.slidePageId, 'th')
      expect(slides.map((s) => s.image)).toEqual([m1, m0, m2])
      expect(slides.map((s) => s.hotspots)).toEqual([1, 0, 0])
    })

    test('deleting a slide keeps its image in the library', async ({ page }) => {
      await openCardMenu(page, 0)
      await page.getByRole('menuitem', { name: 'ลบสไลด์' }).click()
      await expect(page.getByRole('heading', { name: 'ลบสไลด์ 1?' })).toBeVisible()
      await expect(page.getByText('สไลด์นี้จะหายจากหน้านี้เมื่อกดบันทึก รูปยังอยู่ในคลังรูป')).toBeVisible()
      await page.getByRole('button', { name: 'ลบสไลด์' }).click()
      await expect(page.locator('.slide-card')).toHaveCount(2)
      await saveDocument(page)
      expect((await readSlides(fx.slidePageId, 'th')).map((s) => s.image)).toEqual([m1, m2])
      expect((await (await getTestPayload()).findByID({ collection: 'media', id: m0, overrideAccess: true })).id).toBe(m0)
    })

    test('edit links on the image opens that row in the list view', async ({ page }) => {
      await openCardMenu(page, 1)
      await page.getByRole('menuitem', { name: 'แก้ลิงก์บนรูป' }).click()
      await expect(page.getByRole('button', { name: 'แบบรายการ (ละเอียด)' })).toHaveAttribute('aria-pressed', 'true')
      // Payload's number input is `field-<path with __ for .>`.
      await expect(page.locator('input#field-slides__1__hotspots__0__x')).toBeVisible()
    })

    test('the cards cannot change while the page saves', async ({ page }) => {
      // Hold the save request so the saving state lasts until the checks are done.
      let release!: () => void
      const held = new Promise<void>((resolve) => (release = resolve))
      await page.route(
        (url) => url.pathname === `/api/slide-pages/${fx.slidePageId}`,
        async (route) => {
          if (route.request().method() !== 'GET') await held
          await route.continue()
        },
      )
      await page.locator('.slide-card').nth(1).locator('.slide-card__switch').click()
      await page.locator('#action-save').click()
      const first = page.locator('.slide-card').first()
      await expect(first.locator('.slide-card__switch')).toBeDisabled()
      await expect(first.getByRole('button', { name: 'ตัวเลือกสไลด์ 1', exact: true })).toBeDisabled()
      await expect(first).not.toHaveClass(/\bslide-card--draggable\b/)
      release()
      await expect(page.locator('.payload-toast-container')).toContainText(SAVE_SUCCESS_TOAST)
      await expect(first.locator('.slide-card__switch')).toBeEnabled()
      await expect(first.getByRole('button', { name: 'ตัวเลือกสไลด์ 1', exact: true })).toBeEnabled()
      await expect(first).toHaveClass(/\bslide-card--draggable\b/)
    })

    test('a row the server rejects is marked on its card', async ({ page }) => {
      // In the list view, give slide 1 a link on its image of type "internal" with no page and no position.
      await openCardMenu(page, 0)
      await page.getByRole('menuitem', { name: 'แก้ลิงก์บนรูป' }).click()
      await page.locator('#field-slides__0__hotspots > .array-field__add-row').click()
      await expect(page.locator('#field-slides__0__hotspots__0__x')).toBeVisible()
      await page.getByRole('button', { name: 'แบบการ์ด' }).click()

      await page.locator('#action-save').click()
      await expect(page.locator('.payload-toast-container .toast-error')).toBeVisible()
      const first = page.locator('.slide-card').first()
      await expect(first).toHaveClass(/\bslide-card--error\b/)
      await expect(first.locator('.slide-card__error')).toHaveText('มีข้อผิดพลาด แก้ได้ในมุมมองรายการ')
      await expect(page.locator('.slide-card--error')).toHaveCount(1)
      expect((await readSlides(fx.slidePageId, 'th')).map((s) => s.hotspots)).toEqual([0, 1, 0])
    })
  })
})
