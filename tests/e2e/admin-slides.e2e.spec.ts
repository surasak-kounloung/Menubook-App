import { test, expect, type Locator, type Page } from '@playwright/test'

import type { Media } from '@/payload-types'

import { loginAs, readSlides, SAVE_SUCCESS_TOAST, saveDocument, seedSlideCardFixtures, waitForHydration } from '../helpers/e2e'
import { makeImage, uploadImage } from '../helpers/images'
import { getTestPayload } from '../helpers/testPayload'

async function openSlidePage(page: Page, id: number | string): Promise<void> {
  await page.goto(`/vsq-backoffice/collections/slide-pages/${id}`)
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

type FileInput = { name: string; mimeType: string; buffer: Buffer }

/** A small JPEG file for a file input; different seeds give different bytes (and so different stored names). */
async function jpegFile(name: string, seed: number): Promise<FileInput> {
  return { name, mimeType: 'image/jpeg', buffer: await makeImage({ width: 400, height: 500, format: 'jpeg', seed }) }
}

/** Adds a JPEG to the media library from the test process, as an image uploaded earlier. */
async function libraryImage(name: string, seed: number): Promise<Media> {
  const data = await makeImage({ width: 800, height: 1000, format: 'jpeg', seed })
  return uploadImage(await getTestPayload(), name, data, 'image/jpeg')
}

/** Opens the image popup of `button` and gives `files` to the file chooser that "อัปโหลดจากเครื่อง" opens. */
async function uploadThrough(page: Page, button: Locator, files: FileInput[]): Promise<void> {
  await button.click()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('menuitem', { name: 'อัปโหลดจากเครื่อง' }).click()
  await (await chooser).setFiles(files)
}

/** The stored filename of a media document. */
async function filenameOf(id: number | string | null): Promise<string> {
  if (id === null) return ''
  const media = await (await getTestPayload()).findByID({ collection: 'media', id, depth: 0, overrideAccess: true })
  return media.filename ?? ''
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
    // Payload closes its nav by default below its large breakpoint; open it with its own toggler. The page arrives with
    // the nav open and Payload folds it a moment later, so look again until it stays open.
    const navOpen = page.locator('.template-default--nav-open')
    await expect(async () => {
      if ((await navOpen.count()) === 0) await page.locator('button.nav-toggler').first().click()
      await page.waitForTimeout(500)
      await expect(navOpen).toHaveCount(1, { timeout: 1 })
    }).toPass({ timeout: 15_000 })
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
    await expect(page.locator('#field-slides > .array-field__add-row')).toHaveText('เพิ่ม สไลด์')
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
    await page.goto(`/vsq-backoffice/collections/slide-pages/${fx.slidePageId}`)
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

    test('pressing and moving inside an open menu does not drag its card', async ({ page }) => {
      await openCardMenu(page, 0)
      // A point of the menu's popup (portalled out of the card) that is not one of its buttons.
      const point = await page.getByRole('menu').evaluate((menu) => {
        const content = menu.closest('.popup__content')!
        const box = content.getBoundingClientRect()
        for (let y = box.top + 1; y < box.bottom; y += 2) {
          for (let x = box.left + 1; x < box.right; x += 2) {
            const hit = document.elementFromPoint(x, y)
            if (hit && content.contains(hit) && !hit.closest('button')) return { x, y }
          }
        }
        return null
      })
      expect(point).not.toBeNull()
      const target = (await page.locator('.slide-card').nth(2).locator('.slide-card__media').boundingBox())!
      await page.mouse.move(point!.x, point!.y)
      await page.mouse.down()
      await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 20 })
      await expect(page.locator('.slide-card--dragging')).toHaveCount(0)
      await page.mouse.up()
      await expect(page.locator('.slide-card').first().locator('.slide-card__filename')).toHaveAttribute('title', fx.media[0].filename!)
    })
  })

  test.describe('changing and adding images', () => {
    let m1: number, m2: number
    test.beforeEach(() => {
      ;[, m1, m2] = fx.media.map((m) => m.id)
    })

    test('change image from the library replaces only that slide', async ({ page }) => {
      const extra = await libraryImage('extra.jpg', 50)
      const first = page.locator('.slide-card').first()
      await first.getByRole('button', { name: 'เปลี่ยนรูป', exact: true }).click()
      await page.getByRole('menuitem', { name: 'เลือกจากคลังรูป' }).click()
      await page.locator('.list-drawer').getByText(extra.filename!, { exact: true }).click()
      await expect(page.locator('.list-drawer')).toHaveCount(0)
      await expect(first.locator('.slide-card__filename')).toHaveAttribute('title', extra.filename!)
      await saveDocument(page)
      expect((await readSlides(fx.slidePageId, 'th')).map((s) => s.image)).toEqual([extra.id, m1, m2])
    })

    test('changing the image of a slide with links warns about their position', async ({ page }) => {
      const second = page.locator('.slide-card').nth(1)
      await uploadThrough(page, second.getByRole('button', { name: 'เปลี่ยนรูป', exact: true }), [await jpegFile('change.jpg', 60)])
      await expect(page.getByText('สไลด์นี้มีลิงก์บนรูป 1 จุด ตรวจตำแหน่งลิงก์ในมุมมองรายการ')).toBeVisible()
      await expect(second.locator('.slide-card__filename')).toHaveAttribute('title', /^change-/)
      await expect(second.locator('.slide-card__links')).toHaveText('ลิงก์ 1')
    })

    test('adding several images appends them in order in this language only', async ({ page }) => {
      await uploadThrough(page, page.getByRole('button', { name: '+ เพิ่มสไลด์' }), [
        await jpegFile('new-1.jpg', 71),
        await jpegFile('new-2.jpg', 72),
      ])
      await expect(page.locator('.slide-card')).toHaveCount(5)
      // The last card added is highlighted for a moment and scrolled into view.
      const last = page.locator('.slide-card').nth(4)
      await expect(last).toHaveClass(/\bslide-card--new\b/)
      await expect(last).toBeInViewport({ ratio: 1 })
      await saveDocument(page) // Review Focus 1: saved right away, no wait for the rows to settle
      const th = await readSlides(fx.slidePageId, 'th')
      expect(th).toHaveLength(5)
      expect(th.slice(3).every((s) => s.visible && s.image !== null)).toBe(true)
      expect(await filenameOf(th[3].image)).toMatch(/^new-1-/)
      expect(await filenameOf(th[4].image)).toMatch(/^new-2-/)
      expect(await readSlides(fx.slidePageId, 'en')).toEqual([])
    })

    test('the highlight stays on the card just added when another card moves', async ({ page }) => {
      await uploadThrough(page, page.getByRole('button', { name: '+ เพิ่มสไลด์' }), [await jpegFile('ring.jpg', 161)])
      const added = page.locator('.slide-card').nth(3)
      await expect(added).toHaveClass(/\bslide-card--new\b/)
      const addedId = await added.getAttribute('data-row-id')
      // Slide 1 moves after it, so the new slide becomes the third card.
      await openCardMenu(page, 0)
      await page.getByRole('menuitem', { name: 'ย้ายไปท้ายสุด' }).click()
      const last = page.locator('.slide-card').nth(3)
      await expect(last.locator('.slide-card__filename')).toHaveAttribute('title', fx.media[0].filename!)
      await expect(page.locator('.slide-card').nth(2)).toHaveAttribute('data-row-id', addedId!)
      // Read once, not retried: a ring that followed the position would now be on slide 1 for the rest of its moment.
      expect(await last.getAttribute('class')).not.toMatch(/\bslide-card--new\b/)
    })

    test('a card just added only shows until the server has filled in its row', async ({ page }) => {
      // Hold Payload's form-state requests (server actions POSTed to the page) so the added row stays loading.
      let release!: () => void
      const held = new Promise<void>((resolve) => (release = resolve))
      await page.route(
        (url) => url.pathname === `/vsq-backoffice/collections/slide-pages/${fx.slidePageId}`,
        async (route) => {
          if (route.request().method() === 'POST') await held
          await route.continue()
        },
      )
      await uploadThrough(page, page.getByRole('button', { name: '+ เพิ่มสไลด์' }), [await jpegFile('wait.jpg', 131)])
      const added = page.locator('.slide-card').nth(3)
      await expect(added).toHaveClass(/\bslide-card--loading\b/)
      await expect(added).not.toHaveClass(/\bslide-card--draggable\b/)
      await expect(added.getByRole('switch', { name: 'แสดงสไลด์ 4', exact: true })).toBeDisabled()
      await expect(added.getByRole('button', { name: 'ตัวเลือกสไลด์ 4', exact: true })).toBeDisabled()
      await expect(added.getByRole('button', { name: 'เปลี่ยนรูป', exact: true })).toBeDisabled()
      await expect(added.locator('.slide-card__empty')).toHaveCount(0)
      await expect(added.locator('.slide-card__image')).toHaveAttribute('src', /^\/media\//)
      release()
      await expect(added).not.toHaveClass(/\bslide-card--loading\b/)
      await expect(added.getByRole('switch', { name: 'แสดงสไลด์ 4', exact: true })).toBeEnabled()
      await expect(added).toHaveClass(/\bslide-card--draggable\b/)
    })

    test('a gif or an oversize file is refused by name and the rest are added', async ({ page }) => {
      // Review Focus 2. The upload is held at first, to see its progress.
      let release!: () => void
      const held = new Promise<void>((resolve) => (release = resolve))
      await page.route('**/api/media', async (route) => {
        if (route.request().method() === 'POST') await held
        await route.continue()
      })
      const add = page.getByRole('button', { name: '+ เพิ่มสไลด์' })
      await uploadThrough(page, add, [
        await jpegFile('ok.jpg', 81),
        { name: 'bad.gif', mimeType: 'image/gif', buffer: await makeImage({ width: 1, height: 1, format: 'gif', seed: 1 }) },
        { name: 'big.jpg', mimeType: 'image/jpeg', buffer: Buffer.alloc(20 * 1024 * 1024 + 1) },
      ])
      // Only the file that may go is uploaded; meanwhile no other image can be picked.
      await expect(page.locator('.slide-cards__progress')).toHaveText('กำลังอัปโหลด 0/1')
      await expect(add).toBeDisabled()
      release()
      await expect(page.locator('.slide-cards__progress')).toHaveCount(0)
      await expect(add).toBeEnabled()
      const errors = page.locator('.slide-cards__errors')
      await expect(errors).toContainText('bad.gif: ใช้ได้เฉพาะไฟล์ JPG, PNG หรือ WebP')
      await expect(errors).toContainText('big.jpg: ไฟล์ใหญ่เกิน 20MB')
      await expect(page.locator('.slide-card')).toHaveCount(4)
      await errors.getByRole('button', { name: 'ปิด' }).click()
      await expect(errors).toHaveCount(0)
    })

    test('the page cannot be saved while images upload', async ({ page }) => {
      // A change first, so that only the upload can keep บันทึก disabled.
      await page.locator('.slide-card').nth(1).locator('.slide-card__switch').click()
      const save = page.locator('#action-save')
      await expect(save).toBeEnabled()
      const saves: string[] = []
      page.on('request', (request) => {
        if (request.method() === 'PATCH' && new URL(request.url()).pathname === `/api/slide-pages/${fx.slidePageId}`) saves.push(request.url())
      })
      let release!: () => void
      const held = new Promise<void>((resolve) => (release = resolve))
      await page.route('**/api/media', async (route) => {
        if (route.request().method() === 'POST') await held
        await route.continue()
      })
      await uploadThrough(page, page.getByRole('button', { name: '+ เพิ่มสไลด์' }), [await jpegFile('held.jpg', 141)])
      await expect(page.locator('.slide-cards__progress')).toHaveText('กำลังอัปโหลด 0/1')
      await expect(save).toBeDisabled()
      // Payload's save hotkey is absorbed too: it would have sent a save without the new slide.
      await page.keyboard.press('Control+s')
      release()
      await expect(page.locator('.slide-card')).toHaveCount(4)
      await expect(save).toBeEnabled()
      await saveDocument(page)
      expect(saves).toHaveLength(1)
      const th = await readSlides(fx.slidePageId, 'th')
      expect(th.map((s) => s.visible)).toEqual([true, true, true, true])
      expect(await filenameOf(th[3].image)).toMatch(/^held-/)
    })

    test('several images from the library are added in the order they were ticked', async ({ page }) => {
      const a = await libraryImage('pick-a.jpg', 91)
      const b = await libraryImage('pick-b.jpg', 92)
      await page.getByRole('button', { name: '+ เพิ่มสไลด์' }).click()
      await page.getByRole('menuitem', { name: 'เลือกจากคลังรูป' }).click()
      const drawer = page.locator('.list-drawer')
      await expect(drawer.locator('tr', { hasText: b.filename! })).toBeVisible()
      // Tick the one shown lower first, so the order of ticking is not the order of the list.
      const shown = await drawer.locator('tbody tr').allTextContents()
      const lowerFirst = shown.findIndex((text) => text.includes(a.filename!)) > shown.findIndex((text) => text.includes(b.filename!)) ? [a, b] : [b, a]
      for (const media of lowerFirst) {
        await drawer.locator('tr', { hasText: media.filename! }).locator('input[type="checkbox"]').check()
      }
      await drawer.getByText('เลือก 2', { exact: true }).click()
      await expect(page.locator('.slide-card')).toHaveCount(5)
      await saveDocument(page)
      expect((await readSlides(fx.slidePageId, 'th')).map((s) => s.image).slice(3)).toEqual(lowerFirst.map((m) => m.id))
    })

    test('cards added in card view work in the list view', async ({ page }) => {
      // Review Focus 3
      await uploadThrough(page, page.getByRole('button', { name: '+ เพิ่มสไลด์' }), [await jpegFile('list-1.jpg', 101)])
      await expect(page.locator('.slide-card')).toHaveCount(4)
      // The new row has the rest of its form state (its links among it) once the server has answered.
      await expect(page.locator('.slide-card').nth(3)).not.toHaveClass(/\bslide-card--loading\b/)
      await page.getByRole('button', { name: 'แบบรายการ (ละเอียด)' }).click()
      // Rows open collapsed in the list view (initCollapsed), the new one too.
      const row = page.locator('#slides-row-3')
      await row.locator('.collapsible__toggle--collapsed').first().click()
      await page.locator('#field-slides__3__hotspots > .array-field__add-row').click()
      await expect(page.locator('#field-slides__3__hotspots__0__x')).toBeVisible()
      // A complete link, so the page saves: an external URL and its box on the image.
      await row.getByText('URL ภายนอก', { exact: true }).click()
      await page.locator('#field-slides__3__hotspots__0__link__url').fill('https://example.com/promo')
      for (const [name, value] of [['x', '10'], ['y', '20'], ['width', '300'], ['height', '200']]) {
        await page.locator(`#field-slides__3__hotspots__0__${name}`).fill(value)
      }
      await page.getByRole('button', { name: 'แบบการ์ด' }).click()
      await expect(page.locator('.slide-card')).toHaveCount(4)
      const fourth = page.locator('.slide-card').nth(3)
      await expect(fourth.locator('.slide-card__image')).toHaveAttribute('src', /^\/media\//)
      await expect(fourth.locator('.slide-card__links')).toHaveText('ลิงก์ 1')
      await saveDocument(page)
      const th = await readSlides(fx.slidePageId, 'th')
      expect(th).toHaveLength(4)
      expect(await filenameOf(th[3].image)).toMatch(/^list-1-/)
      expect(th[3].hotspots).toBe(1)
    })

    test('a language with no slides offers adding and leaves Thai alone', async ({ page }) => {
      // Review Focus 4
      await page.goto(`/vsq-backoffice/collections/slide-pages/${fx.slidePageId}?locale=en`)
      await waitForHydration(page, '.slide-cards')
      const empty = page.locator('.slide-cards__empty')
      await expect(empty).toContainText('ยังไม่มีสไลด์ในภาษานี้')
      await uploadThrough(page, empty.getByRole('button', { name: '+ เพิ่มสไลด์' }), [await jpegFile('en-1.jpg', 111)])
      await expect(page.locator('.slide-card')).toHaveCount(1)
      await saveDocument(page)
      expect(await readSlides(fx.slidePageId, 'en')).toHaveLength(1)
      expect(await readSlides(fx.slidePageId, 'th')).toHaveLength(3)
    })

    test('dropping image files on the cards adds them', async ({ page }) => {
      const jpeg = (await makeImage({ width: 300, height: 400, format: 'jpeg', seed: 121 })).toString('base64')
      const dataTransfer = await page.evaluateHandle((base64) => {
        const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
        const transfer = new DataTransfer()
        transfer.items.add(new File([bytes], 'dropped.jpg', { type: 'image/jpeg' }))
        return transfer
      }, jpeg)
      await page.dispatchEvent('.slide-cards', 'dragenter', { dataTransfer })
      await page.dispatchEvent('.slide-cards', 'dragover', { dataTransfer })
      await expect(page.locator('.slide-cards--drop')).toContainText('วางรูปเพื่อเพิ่มสไลด์')
      await page.dispatchEvent('.slide-cards', 'drop', { dataTransfer })
      await expect(page.locator('.slide-card')).toHaveCount(4)
      await expect(page.locator('.slide-cards--drop')).toHaveCount(0)
      await expect(page.locator('.slide-card').nth(3).locator('.slide-card__filename')).toHaveAttribute('title', /^dropped-/)
    })
  })

  test.describe('the flag bar', () => {
    const flag = (page: Page, code: 'th' | 'en' | 'cn') => page.locator(`.locale-flags__item[data-locale="${code}"]`)
    const leaveDialog = (page: Page) => page.getByText('ออกโดยไม่บันทึก')

    test('a change on the cards alone asks before switching language', async ({ page }) => {
      // Guards Payload's leave dialog against an upgrade: only the form state of the cards has changed.
      const second = page.getByRole('switch', { name: 'แสดงสไลด์ 2', exact: true })
      await second.click()
      await flag(page, 'en').click()
      await expect(leaveDialog(page)).toBeVisible()
      await page.getByRole('button', { name: 'อยู่หน้านี้ต่อ' }).click()
      await expect(leaveDialog(page)).toBeHidden()
      await expect(page).not.toHaveURL(/locale=en/)
      await expect(second).toHaveAttribute('aria-checked', 'true')
      await expect(page.locator('.slide-cards__summary')).toHaveText('3 สไลด์ · กำลังแก้ภาษาไทย')
    })

    test('the flag of the language being edited does nothing', async ({ page }) => {
      // Opened without ?locale=, as from the menu or the dashboard.
      const url = page.url()
      expect(url).not.toContain('locale=')
      const second = page.getByRole('switch', { name: 'แสดงสไลด์ 2', exact: true })
      await second.click()
      await expect(page.locator('#action-save')).toBeEnabled()
      await flag(page, 'th').click()
      await expect(leaveDialog(page)).toHaveCount(0)
      // Nothing covers the cards and nothing reloaded the page: the change is still there and the cards still respond.
      await page.getByRole('switch', { name: 'แสดงสไลด์ 1', exact: true }).click()
      await expect(page.getByRole('switch', { name: 'แสดงสไลด์ 1', exact: true })).toHaveAttribute('aria-checked', 'false')
      await expect(second).toHaveAttribute('aria-checked', 'true')
      await expect(page.locator('.slide-cards__summary')).toHaveText('3 สไลด์ · ซ่อน 1 · กำลังแก้ภาษาไทย')
      await expect(leaveDialog(page)).toHaveCount(0)
      expect(page.url()).toBe(url)
    })

    test('while a language loads the bar shows it and the cards cannot change', async ({ page }) => {
      // Hold the English page, so the switch stays in flight until the checks are done.
      let release!: () => void
      const held = new Promise<void>((resolve) => (release = resolve))
      let holding = 0
      await page.route(
        (url) => url.pathname === `/vsq-backoffice/collections/slide-pages/${fx.slidePageId}` && url.searchParams.get('locale') === 'en',
        async (route) => {
          if (route.request().method() === 'GET') {
            holding++
            await held
          }
          await route.continue()
        },
      )
      const bar = page.locator('nav.locale-flags')
      await expect(bar).not.toHaveAttribute('aria-busy', 'true')
      await flag(page, 'en').click()
      await expect.poll(() => holding).toBeGreaterThan(0)
      await expect(page).not.toHaveURL(/locale=en/)
      await expect(bar).toHaveAttribute('aria-busy', 'true')
      await expect(bar).toHaveClass(/\blocale-flags--loading\b/)
      const first = page.locator('.slide-card').first()
      await expect(first.locator('.slide-card__switch')).toBeDisabled()
      await expect(first.getByRole('button', { name: 'ตัวเลือกสไลด์ 1', exact: true })).toBeDisabled()
      await expect(page.getByRole('button', { name: '+ เพิ่มสไลด์' })).toBeDisabled()
      await expect(first).not.toHaveClass(/\bslide-card--draggable\b/)
      release()
      await expect(page).toHaveURL(/[?&]locale=en/)
      await expect(page.locator('.slide-cards__empty')).toContainText('ยังไม่มีสไลด์ในภาษานี้')
      await expect(bar).not.toHaveAttribute('aria-busy', 'true')
      await expect(page.getByRole('button', { name: '+ เพิ่มสไลด์' })).toBeEnabled()
    })

    test('leaving while images upload asks first', async ({ page }) => {
      let release!: () => void
      const held = new Promise<void>((resolve) => (release = resolve))
      await page.route('**/api/media', async (route) => {
        if (route.request().method() === 'POST') await held
        await route.continue()
      })
      // Nothing else has changed: only the upload can make Payload ask.
      await expect(page.locator('#action-save')).toBeDisabled()
      await uploadThrough(page, page.getByRole('button', { name: '+ เพิ่มสไลด์' }), [await jpegFile('leave.jpg', 151)])
      await expect(page.locator('.slide-cards__progress')).toHaveText('กำลังอัปโหลด 0/1')
      await flag(page, 'en').click()
      await expect(leaveDialog(page)).toBeVisible()
      await page.getByRole('button', { name: 'อยู่หน้านี้ต่อ' }).click()
      await expect(leaveDialog(page)).toBeHidden()
      await expect(page).not.toHaveURL(/locale=en/)
      release()
      await expect(page.locator('.slide-card')).toHaveCount(4)
      await expect(page.locator('.slide-card').nth(3).locator('.slide-card__filename')).toHaveAttribute('title', /^leave-/)
    })
  })
})
