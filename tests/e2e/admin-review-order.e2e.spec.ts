import { test, expect, type Page } from '@playwright/test'
import { createLocalReq } from 'payload'

import { saveReviewOrder } from '@/endpoints/reviewOrder'
import { currentBookOrder } from '@/lib/admin/reviewOrderData'
import { moveId } from '@/lib/admin/reviewOrderBoard'

import { loginAs, seedReviewOrderFixtures, waitForHydration } from '../helpers/e2e'
import { createUser, getTestPayload, resetDb, TEST_PASSWORD } from '../helpers/testPayload'

const BOARD = '/vsq-backoffice/review-order'
const ORDER_CHANGED = 'ลำดับรีวิวของสมุดนี้ถูกเปลี่ยนจากที่อื่นระหว่างที่คุณจัด'
const SET_CHANGED = 'มีรีวิวถูกเพิ่มหรือลบระหว่างจัดลำดับ กรุณาโหลดลำดับล่าสุด'
const LEAVE_QUESTION = 'มีลำดับที่ยังไม่บันทึก ออกจากหน้านี้หรือไม่'

// Eight cards a row need the full width: the nav stays open and the content is about 1,200px wide.
test.use({ viewport: { width: 1600, height: 1000 } })

const cards = (page: Page) => page.locator('.review-order-card')
const cardOf = (page: Page, id: number) => page.locator(`.review-order-card[data-review-id="${id}"]`)
const saveButton = (page: Page) => page.getByRole('button', { name: 'บันทึกลำดับ', exact: true })
const cancelButton = (page: Page) => page.getByRole('button', { name: 'ยกเลิก', exact: true })
const movedBadge = (page: Page) => page.getByText(/^ย้ายแล้ว \d+ รายการ ยังไม่บันทึก$/)
// Scoped: Next.js keeps an empty route announcer with the same role on every page.
const boardAlert = (page: Page) => page.locator('.review-order__bar').getByRole('alert')
const savedToast = (page: Page) => page.locator('.payload-toast-container .toast-success').filter({ hasText: 'บันทึกลำดับแล้ว' })
const leaveQuestion = (page: Page) => page.getByRole('heading', { name: LEAVE_QUESTION })
const stayButton = (page: Page) => page.getByRole('button', { name: 'อยู่ต่อ', exact: true })
const leaveButton = (page: Page) => page.getByRole('button', { name: 'ออกจากหน้านี้', exact: true })
// The menu item of the page, inside whatever the page puts right after the menu item "รีวิว".
const navLinkAfterReviews = (page: Page) => page.locator('#nav-reviews + * #nav-review-order')

async function openBoard(page: Page): Promise<void> {
  await page.goto(BOARD)
  await waitForHydration(page, '.review-order-card')
}

/** The review ids of the cards, as the page shows them. */
async function shownIds(page: Page): Promise<number[]> {
  return cards(page).evaluateAll((elements) => elements.map((element) => Number(element.getAttribute('data-review-id'))))
}

async function storedOrder(bookId: number): Promise<number[]> {
  return (await currentBookOrder(await getTestPayload(), bookId)).map((review) => review.id)
}

/**
 * After a save or a reload the page asks the server again and the board starts over; until then the cards are locked.
 * Wait until they can be dragged again.
 */
async function waitForBoard(page: Page): Promise<void> {
  await expect(cards(page).first()).toHaveClass(/\bslide-card--draggable\b/)
}

/**
 * Drags card `from` onto card `to` (0-based) with the mouse: down on the middle of its image, then in 20 steps to just
 * past the middle of the target's image (Payload's sensor starts a drag after 5px), then up. Both cards must fit on the
 * screen together.
 */
async function dragCard(page: Page, from: number, to: number): Promise<void> {
  await cards(page).nth(from).scrollIntoViewIfNeeded()
  await cards(page).nth(to).scrollIntoViewIfNeeded()
  const start = (await cards(page).nth(from).locator('.slide-card__media').boundingBox())!
  const end = (await cards(page).nth(to).locator('.slide-card__media').boundingBox())!
  const endX = end.x + end.width / 2 + Math.sign(end.x - start.x) * 10
  const endY = end.y + end.height / 2 + Math.sign(end.y - start.y) * 10
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2)
  await page.mouse.down()
  await page.mouse.move(endX, endY, { steps: 20 })
  await page.mouse.up()
}

/** Opens the ⋯ menu of the card at `index` (0-based), whose name carries its 1-based number. */
async function openCardMenu(page: Page, index: number): Promise<void> {
  await cards(page)
    .nth(index)
    .getByRole('button', { name: `ตัวเลือกรีวิว ${index + 1}`, exact: true })
    .click()
  await expect(page.getByRole('menu')).toBeVisible()
}

/** Another staff member swaps the last two reviews of the book; returns the order now stored. */
async function changeOrderElsewhere(bookId: number, email: string): Promise<number[]> {
  const payload = await getTestPayload()
  const loaded = await storedOrder(bookId)
  const ids = [...loaded.slice(0, -2), loaded[loaded.length - 1], loaded[loaded.length - 2]]
  const { docs } = await payload.find({ collection: 'users', where: { email: { equals: email } }, limit: 1, overrideAccess: true })
  const result = await saveReviewOrder(await createLocalReq({ user: docs[0] }, payload), { book: bookId, ids, loaded })
  expect(result.status).toBe(200)
  return ids
}

test.describe('Review order', () => {
  let fx: Awaited<ReturnType<typeof seedReviewOrderFixtures>>

  test.beforeEach(async ({ page }) => {
    fx = await seedReviewOrderFixtures()
    await loginAs(page, fx.adminEmail, fx.password)
    await openBoard(page)
  })

  test('shows the main book first, eight cards a row, with numbers and badges', async ({ page }) => {
    await expect(page.getByRole('heading', { level: 1, name: 'จัดลำดับรีวิว' })).toBeVisible()
    await expect(page.getByRole('tab')).toHaveText(['main · 40', 'picolaser · 3'])
    await expect(page.getByRole('tab', { name: 'main · 40' })).toHaveAttribute('aria-selected', 'true')
    await expect(cards(page)).toHaveCount(40)
    expect(await shownIds(page)).toEqual(fx.mainIds)

    // Payload may still animate the content to its final width: look until the first row has settled.
    await expect
      .poll(async () => {
        const boxes = await Promise.all([...Array(9).keys()].map(async (i) => (await cards(page).nth(i).boundingBox())!.y))
        return { firstEightOnOneRow: boxes.slice(0, 8).every((y) => y === boxes[0]), ninthLower: boxes[8] > boxes[0] }
      })
      .toEqual({ firstEightOnOneRow: true, ninthLower: true })

    const first = cards(page).first()
    await expect(first.locator('.slide-card__number')).toHaveText('1')
    await expect(first.locator('.slide-card__image')).toHaveAttribute('src', /^\/media\//)
    await expect(first.locator('.review-order-card__tags')).toHaveAttribute('title', 'ป้าย 1')
    await expect(first.locator('.review-order-card__lang')).toHaveText(['TH', 'EN', 'CN'])
    const fifth = cards(page).nth(4)
    await expect(fifth.locator('.review-order-card__lang')).toHaveText(['ไม่แสดง'])
    await expect(fifth).toHaveClass(/\breview-order-card--hidden\b/)
    await expect(saveButton(page)).toBeDisabled()
    await expect(cancelButton(page)).toBeDisabled()
  })

  test('dragging a card across rows and saving changes the public page', async ({ page, context }) => {
    // Opened before the save, so that the page is cached with the old order and the save has to refresh it.
    const site = await context.newPage()
    const siteAlts = () => site.locator('.review-beforeafter-list .review-beforeafter-item img').evaluateAll((imgs) => imgs.map((img) => img.getAttribute('alt')))
    await site.goto('/reviews/')
    expect((await siteAlts())[0]).toBe('รีวิว 1')

    await dragCard(page, 0, 9)
    const expected = moveId(fx.mainIds, 0, 9)
    expect(await shownIds(page)).toEqual(expected)
    await expect(movedBadge(page)).toHaveText('ย้ายแล้ว 10 รายการ ยังไม่บันทึก')
    await expect(cardOf(page, fx.mainIds[0])).toHaveClass(/\breview-order-card--moved\b/)
    await expect(cardOf(page, fx.mainIds[0]).locator('.slide-card__number')).toHaveText('10')

    await saveButton(page).click()
    await expect(savedToast(page)).toBeVisible()
    await expect(movedBadge(page)).toHaveCount(0)
    expect(await storedOrder(fx.mainId)).toEqual(expected)
    expect(await storedOrder(fx.picoId)).toEqual(fx.picoIds)
    await waitForBoard(page)
    expect(await shownIds(page)).toEqual(expected)

    await site.goto('/reviews/')
    // Review 5 shows in no language.
    expect((await siteAlts()).slice(0, 9)).toEqual(['รีวิว 2', 'รีวิว 3', 'รีวิว 4', 'รีวิว 6', 'รีวิว 7', 'รีวิว 8', 'รีวิว 9', 'รีวิว 10', 'รีวิว 1'])
  })

  test('shows that it is saving, locks the cards, then leaves without asking', async ({ page }) => {
    await page.route('**/api/reviews/order', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1500))
      await route.continue()
    })
    await dragCard(page, 0, 9)
    const expected = moveId(fx.mainIds, 0, 9)
    await saveButton(page).click()

    const saving = page.getByRole('button', { name: 'กำลังบันทึก…', exact: true })
    await expect(saving).toBeVisible()
    await expect(saving).toBeDisabled()
    await expect(cards(page).first()).not.toHaveClass(/\bslide-card--draggable\b/)

    await expect(savedToast(page)).toBeVisible()
    await expect(saveButton(page)).toBeVisible()
    await waitForBoard(page)
    expect(await storedOrder(fx.mainId)).toEqual(expected)

    // Saved, so there is nothing to lose: leaving asks nothing.
    await page.locator('#nav-reviews').click()
    await expect(page).toHaveURL(/\/vsq-backoffice\/collections\/reviews(\?.*)?$/)
    await expect(leaveQuestion(page)).toHaveCount(0)
  })

  test('drags the first card to the last place in one drag, scrolling the page', async ({ page }) => {
    const viewport = page.viewportSize()!
    const last = cards(page).nth(39)
    const lastMedia = last.locator('.slide-card__media')
    const lastBox = (await lastMedia.boundingBox())!
    // Otherwise the drag would not need to scroll.
    expect(lastBox.y).toBeGreaterThan(viewport.height)
    // The last column. While a card is dragged over the last place, the last card makes room one column to its left,
    // in the same row: its box then shows the row, not the column.
    const targetX = lastBox.x + lastBox.width / 2 + 10

    // dnd-kit scrolls while the mouse is in the bottom fifth of the screen, the faster the nearer the edge. Held just
    // inside that band, it scrolls slowly enough to read where the page is.
    const holdY = viewport.height * 0.8 + 30

    const start = (await cards(page).first().locator('.slide-card__media').boundingBox())!
    await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2)
    await page.mouse.down()
    await page.mouse.move(targetX, holdY, { steps: 20 })
    // Hold there, nudging the mouse, until the page has scrolled to its end with the last card in view.
    let nudge = 0
    let previous = -1
    await expect(async () => {
      nudge = 1 - nudge
      await page.mouse.move(targetX - nudge, holdY)
      const box = (await last.boundingBox())!
      const scrolled = await page.evaluate(() => window.scrollY)
      const settled = scrolled === previous
      previous = scrolled
      expect({ inView: box.y + box.height <= viewport.height, settled }, `at scrollY ${scrolled}`).toEqual({ inView: true, settled: true })
    }).toPass({ intervals: [100], timeout: 20_000 })
    expect(previous).toBeGreaterThan(0)

    const box = (await lastMedia.boundingBox())!
    await page.mouse.move(targetX, box.y + box.height / 2 + 10, { steps: 5 })
    await page.mouse.up()

    const expected = moveId(fx.mainIds, 0, 39)
    expect(await shownIds(page)).toEqual(expected)
    await saveButton(page).click()
    await expect(savedToast(page)).toBeVisible()
    const stored = await storedOrder(fx.mainId)
    expect(stored[stored.length - 1]).toBe(fx.mainIds[0])
    expect(stored).toEqual(expected)
    await waitForBoard(page)
  })

  test('moves with the menu: first, last and position', async ({ page }) => {
    const third = cardOf(page, fx.mainIds[2])
    await openCardMenu(page, 2)
    await page.getByRole('menuitem', { name: 'ย้ายไปแรกสุด' }).click()
    await expect(third.locator('.slide-card__number')).toHaveText('1')
    await expect(third).toHaveClass(/\breview-order-card--moved\b/)
    let expected = moveId(fx.mainIds, 2, 0)

    await openCardMenu(page, 0)
    await page.getByRole('menuitem', { name: 'ย้ายไปท้ายสุด' }).click()
    await expect(third.locator('.slide-card__number')).toHaveText('40')
    // Moved by the menu, the card is scrolled into view.
    await expect(third).toBeInViewport()
    expected = moveId(expected, 0, 39)

    const tenth = expected[9]
    await openCardMenu(page, 9)
    await page.getByRole('menuitem', { name: 'ย้ายไปตำแหน่งที่…' }).click()
    await expect(page.getByRole('heading', { name: 'ย้ายรีวิว 10' })).toBeVisible()
    await page.getByLabel('ลำดับใหม่').fill('2')
    await page.getByRole('button', { name: 'ย้าย', exact: true }).click()
    await expect(cardOf(page, tenth).locator('.slide-card__number')).toHaveText('2')
    expected = moveId(expected, 9, 1)
    expect(await shownIds(page)).toEqual(expected)
    await expect(movedBadge(page)).toBeVisible()

    await openCardMenu(page, 0)
    await expect(page.getByRole('menuitem', { name: 'ย้ายไปแรกสุด' })).toBeDisabled()
    await expect(page.getByRole('menuitem', { name: 'ย้ายไปท้ายสุด' })).toBeEnabled()
    await expect(page.getByRole('menuitem', { name: 'เปิดแก้ไขรีวิวนี้' })).toBeEnabled()
  })

  test('cancel restores the loaded order', async ({ page }) => {
    await dragCard(page, 0, 9)
    await expect(movedBadge(page)).toBeVisible()
    await cancelButton(page).click()
    expect(await shownIds(page)).toEqual(fx.mainIds)
    await expect(movedBadge(page)).toHaveCount(0)
    await expect(saveButton(page)).toBeDisabled()
    await expect(cancelButton(page)).toBeDisabled()
    expect(await storedOrder(fx.mainId)).toEqual(fx.mainIds)
  })

  test('another tab shows its own book', async ({ page }) => {
    await page.getByRole('tab', { name: 'picolaser · 3' }).click()
    await expect(page).toHaveURL(new RegExp(`\\?book=${fx.picoId}$`))
    await expect(cards(page)).toHaveCount(3)
    await expect(page.getByRole('tab', { name: 'picolaser · 3' })).toHaveAttribute('aria-selected', 'true')
    expect(await shownIds(page)).toEqual(fx.picoIds)
  })

  test('an order changed elsewhere offers to overwrite or reload', async ({ page }) => {
    await dragCard(page, 0, 9)
    const mine = moveId(fx.mainIds, 0, 9)
    await changeOrderElsewhere(fx.mainId, fx.adminEmail)
    await saveButton(page).click()
    const alert = boardAlert(page)
    await expect(alert).toContainText(ORDER_CHANGED)
    await expect(alert.getByRole('button')).toHaveText(['บันทึกลำดับของฉันทับ', 'โหลดลำดับล่าสุด'])
    await alert.getByRole('button', { name: 'บันทึกลำดับของฉันทับ' }).click()
    await expect(savedToast(page)).toBeVisible()
    await expect(alert).toHaveCount(0)
    expect(await storedOrder(fx.mainId)).toEqual(mine)

    await waitForBoard(page)
    await dragCard(page, 0, 9)
    await expect(movedBadge(page)).toBeVisible()
    const theirs = await changeOrderElsewhere(fx.mainId, fx.adminEmail)
    await saveButton(page).click()
    await expect(alert).toContainText(ORDER_CHANGED)
    await alert.getByRole('button', { name: 'โหลดลำดับล่าสุด' }).click()
    await expect.poll(() => shownIds(page)).toEqual(theirs)
    await expect(movedBadge(page)).toHaveCount(0)
    await expect(alert).toHaveCount(0)
    expect(await storedOrder(fx.mainId)).toEqual(theirs)
  })

  test('a review added elsewhere asks to reload', async ({ page }) => {
    const payload = await getTestPayload()
    const { docs: media } = await payload.find({ collection: 'media', limit: 1, depth: 0, overrideAccess: true })
    const added = await payload.create({ collection: 'reviews', data: { book: fx.mainId, cardImage: media[0].id }, overrideAccess: true })

    await dragCard(page, 0, 9)
    await saveButton(page).click()
    const alert = boardAlert(page)
    await expect(alert).toContainText(SET_CHANGED)
    await expect(alert.getByRole('button')).toHaveText(['โหลดลำดับล่าสุด'])
    expect(await storedOrder(fx.mainId)).toEqual([added.id, ...fx.mainIds])

    await alert.getByRole('button', { name: 'โหลดลำดับล่าสุด' }).click()
    await expect(cards(page)).toHaveCount(41)
    await expect(page.getByRole('tab', { name: 'main · 41' })).toBeVisible()
    expect(await shownIds(page)).toEqual([added.id, ...fx.mainIds])
  })

  test('a failed save keeps the order', async ({ page }) => {
    await page.route('**/api/reviews/order', (route) => route.fulfill({ status: 500, json: { message: 'x' } }))
    await dragCard(page, 0, 9)
    const mine = moveId(fx.mainIds, 0, 9)
    await saveButton(page).click()
    await expect(boardAlert(page)).toHaveText('x')
    await expect(movedBadge(page)).toBeVisible()
    await expect(saveButton(page)).toBeEnabled()
    expect(await shownIds(page)).toEqual(mine)

    // No answer at all: the page says so in its own words.
    await page.unroute('**/api/reviews/order')
    await page.route('**/api/reviews/order', (route) => route.abort())
    await saveButton(page).click()
    await expect(boardAlert(page)).toHaveText('บันทึกลำดับไม่สำเร็จ ลองอีกครั้ง')
    await expect(saveButton(page)).toBeEnabled()
    expect(await shownIds(page)).toEqual(mine)
    expect(await storedOrder(fx.mainId)).toEqual(fx.mainIds)
  })

  test('a failure message goes with the next move, a conflict stays', async ({ page }) => {
    await page.route('**/api/reviews/order', (route) => route.fulfill({ status: 500, json: { message: 'x' } }))
    await dragCard(page, 0, 9)
    await saveButton(page).click()
    await expect(boardAlert(page)).toHaveText('x')
    await dragCard(page, 1, 2)
    await expect(boardAlert(page)).toHaveCount(0)

    // A conflict waits for the user's choice, however the cards move meanwhile.
    await page.unroute('**/api/reviews/order')
    await changeOrderElsewhere(fx.mainId, fx.adminEmail)
    await saveButton(page).click()
    await expect(boardAlert(page)).toContainText(ORDER_CHANGED)
    await dragCard(page, 2, 3)
    await expect(movedBadge(page)).toBeVisible()
    await expect(boardAlert(page)).toContainText(ORDER_CHANGED)
  })

  test('"เปิดแก้ไขรีวิวนี้" opens the review in a new page and keeps the order here', async ({ page, context }) => {
    await dragCard(page, 0, 9)
    const mine = moveId(fx.mainIds, 0, 9)
    await openCardMenu(page, 0)
    const [opened] = await Promise.all([
      context.waitForEvent('page'),
      page.getByRole('menuitem', { name: 'เปิดแก้ไขรีวิวนี้' }).click(),
    ])
    await expect(opened).toHaveURL(new RegExp(`/vsq-backoffice/collections/reviews/${mine[0]}$`))
    await expect(leaveQuestion(page)).toHaveCount(0)
    await expect(movedBadge(page)).toBeVisible()
    expect(await shownIds(page)).toEqual(mine)
    await opened.close()
  })
})

test.describe('getting there and leaving', () => {
  let fx: Awaited<ReturnType<typeof seedReviewOrderFixtures>>

  // Logging in ends on the dashboard.
  test.beforeEach(async ({ page }) => {
    fx = await seedReviewOrderFixtures()
    await loginAs(page, fx.adminEmail, fx.password)
  })

  test('the nav link sits right after รีวิว and opens the page', async ({ page }) => {
    const link = navLinkAfterReviews(page)
    await expect(link).toHaveText('จัดลำดับรีวิว')
    await expect(link).toHaveAttribute('href', BOARD)
    // It looks like the menu items around it.
    const look = (selector: string) =>
      page.locator(selector).evaluate((el) => {
        const style = getComputedStyle(el)
        return { color: style.color, font: style.font, padding: style.padding, background: style.backgroundColor }
      })
    expect(await look('#nav-review-order')).toEqual(await look('#nav-books'))

    await waitForHydration(page, '#nav-review-order')
    await link.click()
    await expect(page).toHaveURL(new RegExp(`${BOARD}$`))
    await expect(cards(page)).toHaveCount(40)
    // Shown as the open page, as Payload shows the open collection.
    await expect(navLinkAfterReviews(page).locator('.nav__link-indicator')).toHaveCount(1)
    const openBackground = await page.locator('#nav-review-order').evaluate((el) => getComputedStyle(el).backgroundColor)

    // Payload swaps the element of "รีวิว" as its list opens and closes: the link keeps its place.
    await page.locator('#nav-reviews').click()
    await expect(page).toHaveURL(/\/vsq-backoffice\/collections\/reviews(\?.*)?$/)
    await expect(page.locator('#nav-reviews .nav__link-indicator')).toHaveCount(1)
    // The open page looks like Payload's own open item.
    expect(await page.locator('#nav-reviews').evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(openBackground)
    await expect(navLinkAfterReviews(page)).toHaveAttribute('href', BOARD)
    await expect(navLinkAfterReviews(page).locator('.nav__link-indicator')).toHaveCount(0)

    await navLinkAfterReviews(page).click()
    await expect(page).toHaveURL(new RegExp(`${BOARD}$`))
    await expect(cards(page)).toHaveCount(40)
    await expect(navLinkAfterReviews(page).locator('.nav__link-indicator')).toHaveCount(1)
    await expect(page.locator('#nav-review-order')).toHaveCount(1)
  })

  test('the review list has a button to the page', async ({ page }) => {
    await page.goto('/vsq-backoffice/collections/reviews')
    const button = page.locator('.list-header').getByRole('link', { name: 'จัดลำดับรีวิว', exact: true })
    await expect(button).toHaveAttribute('href', BOARD)
    await waitForHydration(page, '.list-header a[href="/vsq-backoffice/review-order"]')
    await button.click()
    await expect(page).toHaveURL(new RegExp(`${BOARD}$`))
    await expect(cards(page)).toHaveCount(40)
  })

  test('asks before leaving by a back-office link', async ({ page }) => {
    await openBoard(page)
    await dragCard(page, 0, 9)
    const mine = moveId(fx.mainIds, 0, 9)

    await page.locator('#nav-reviews').click()
    await expect(leaveQuestion(page)).toBeVisible()
    await stayButton(page).click()
    await expect(leaveQuestion(page)).toHaveCount(0)
    await expect(page).toHaveURL(new RegExp(`${BOARD}$`))
    await expect(movedBadge(page)).toBeVisible()
    expect(await shownIds(page)).toEqual(mine)

    // The log-out button in the header is a link too.
    await page.locator('.logout-button').click()
    await expect(leaveQuestion(page)).toBeVisible()
    await stayButton(page).click()
    await expect(page).toHaveURL(new RegExp(`${BOARD}$`))

    // A flag only changes `?locale=` of this page, but the page would load again and forget the order.
    await page.locator('.locale-flags__item[data-locale="en"]').click()
    await expect(leaveQuestion(page)).toBeVisible()
    await expect(page).toHaveURL(new RegExp(`${BOARD}$`))
    await leaveButton(page).click()
    await expect(page).toHaveURL(/[?&]locale=en$/)
    await expect(page.locator('.locale-flags__item[aria-current="true"]')).toHaveAttribute('data-locale', 'en')
    await expect(movedBadge(page)).toHaveCount(0)
    expect(await shownIds(page)).toEqual(fx.mainIds)
  })

  test('asks before switching book with unsaved work', async ({ page }) => {
    await openBoard(page)
    await dragCard(page, 0, 9)
    const pico = page.getByRole('tab', { name: 'picolaser · 3' })

    await pico.click()
    await expect(leaveQuestion(page)).toBeVisible()
    await stayButton(page).click()
    await expect(page.getByRole('tab', { name: 'main · 40' })).toHaveAttribute('aria-selected', 'true')
    await expect(page).toHaveURL(new RegExp(`${BOARD}$`))
    await expect(movedBadge(page)).toBeVisible()
    expect(await shownIds(page)).toEqual(moveId(fx.mainIds, 0, 9))

    await pico.click()
    await expect(leaveQuestion(page)).toBeVisible()
    await leaveButton(page).click()
    await expect(page).toHaveURL(new RegExp(`\\?book=${fx.picoId}$`))
    await expect(pico).toHaveAttribute('aria-selected', 'true')
    await expect(cards(page)).toHaveCount(3)
    await expect(movedBadge(page)).toHaveCount(0)
  })

  test('leaves without asking when nothing moved', async ({ page }) => {
    await openBoard(page)
    await page.locator('#nav-reviews').click()
    await expect(page).toHaveURL(/\/vsq-backoffice\/collections\/reviews(\?.*)?$/)
    await expect(leaveQuestion(page)).toHaveCount(0)
  })

  test('reloading with unsaved work asks the browser', async ({ page }) => {
    await openBoard(page)
    const dialogs: string[] = []
    page.on('dialog', (dialog) => {
      dialogs.push(dialog.type())
      void dialog.dismiss()
    })
    await dragCard(page, 0, 9)
    await expect(movedBadge(page)).toBeVisible()
    // Dismissed, the reload never happens: do not wait for it.
    void page.reload().catch(() => {})
    await expect.poll(() => dialogs).toEqual(['beforeunload'])
    await expect(movedBadge(page)).toBeVisible()
    expect(await shownIds(page)).toEqual(moveId(fx.mainIds, 0, 9))
  })
})

test.describe('Review order without the usual fixtures', () => {
  test('signed-out visitors go to the login page', async ({ page }) => {
    await seedReviewOrderFixtures()
    await page.goto(BOARD)
    await expect(page).toHaveURL(/\/vsq-backoffice\/login\?redirect=%2Fvsq-backoffice%2Freview-order$/)
    await expect(page.locator('form.login__form')).toBeVisible()
  })

  test('with no reviews the page says so', async ({ page }) => {
    const payload = await getTestPayload()
    await resetDb(payload)
    const admin = await createUser(payload, 'admin', 'admin-review-order-e2e@test.local')
    await loginAs(page, admin.email, TEST_PASSWORD)
    await page.goto(BOARD)
    await expect(page.getByText('ยังไม่มีรีวิว', { exact: true })).toBeVisible()
    await expect(page.locator('.review-order__grid')).toHaveCount(0)
    await expect(page.getByRole('tab')).toHaveCount(0)
  })
})
