import { expect, test, type Page } from '@playwright/test'

import { pickImage } from '@/lib/mediaUrl'

import { revalidatePublicCache, seedPublicFixtures, waitForHydration } from '../helpers/e2e'
import type { SeededSite } from '../helpers/publicSite'
import { getTestPayload } from '../helpers/testPayload'

let site: SeededSite
test.beforeAll(async ({}, testInfo) => {
  testInfo.setTimeout(180_000)
  site = await seedPublicFixtures()
})
const slide = (n: number) => pickImage(site.media[`slide-${n}.webp`], 'slide')?.url ?? ''
const items = (page: Page) => page.locator('.section-promotion .promotion-list.flickity-enabled .flickity-viewport .flickity-slider .promotion-item')
const thumbs = (page: Page) => page.locator('.section-promotion .promotion-nav.flickity-enabled .promotion-nav-item')
const tapSlide = async (page: Page) => {
  const box = await page.locator('.promotion-list').boundingBox()
  if (!box) throw new Error('no slider box')
  await page.mouse.click(box.x + box.width / 2, box.y + 300)
}
/** Set-up (rulings T4-2 and T5-pre): on `next dev` an action sent before React hydrates, or before Embla is active, is lost. */
const waitForSlides = async (page: Page) => {
  await waitForHydration(page, '.section-promotion')
  await expect(page.locator('.promotion-list .flickity-slider')).toHaveAttribute('style', /translate3d/)
}

test('promotion: visible slides that have an image, in a Flickity-shaped carousel', async ({ page }) => {
  await page.goto('/promotion/')
  await expect(items(page)).toHaveCount(4)
  await expect(thumbs(page)).toHaveCount(4)
  await expect(items(page).nth(0)).toHaveClass(/is-selected/)
  await expect(thumbs(page).nth(0)).toHaveClass(/is-nav-selected/)
  await expect(items(page).nth(0).locator('img')).toHaveAttribute('src', slide(1))
})

test('promotion: the first load asks for three slide images and no thumbnail', async ({ page }) => {
  const requested = new Set<string>()
  page.on('request', (request) => requested.add(new URL(request.url()).pathname))
  await page.goto('/promotion/')
  await page.waitForLoadState('networkidle')
  const slideUrls = [1, 2, 5, 6].map(slide)
  expect(slideUrls.filter((u) => requested.has(u)).sort()).toEqual([slide(1), slide(2), slide(6)].sort())
  expect([...requested].filter((u) => u.endsWith('-thumb.webp'))).toEqual([])
})

test('promotion: tapping the slide shows the header and the thumbnails, tapping again hides them', async ({ page }) => {
  await page.goto('/promotion/')
  await waitForHydration(page, '.section-promotion')
  await tapSlide(page)
  await expect(page.locator('.header')).toHaveClass(/is-active/)
  await expect(page.locator('.promotion-nav')).toHaveClass(/is-active/)
  await expect(thumbs(page).nth(0).locator('img')).toHaveAttribute('src', /-thumb\.webp$/)
  await tapSlide(page)
  await expect(page.locator('.header')).not.toHaveClass(/is-active/)
  await expect(page.locator('.promotion-nav')).not.toHaveClass(/is-active/)
})

test('promotion: a thumbnail selects its slide and the tap hides the strip, like the legacy page', async ({ page }) => {
  await page.goto('/promotion/')
  await waitForSlides(page)
  await tapSlide(page)
  await thumbs(page).nth(2).click()
  await expect(items(page).nth(2)).toHaveClass(/is-selected/)
  await expect(thumbs(page).nth(2)).toHaveClass(/is-nav-selected/)
  await expect(items(page).nth(2).locator('img')).toHaveAttribute('src', slide(5))
  await expect(page.locator('.promotion-nav')).not.toHaveClass(/is-active/)
})

test('promotion: the strip centres the selected thumbnail, as the legacy page does', async ({ page }) => {
  // Twelve thumbnails at 25% of the strip each, so the strip scrolls and a slide in the middle can be centred.
  const payload = await getTestPayload()
  const main = await payload.find({ collection: 'books', where: { isRoot: { equals: true } }, limit: 1, depth: 0, overrideAccess: true })
  const image = site.media['slide-1.webp'].id
  // Set-up and clean-up: a page left by an earlier run or repeat would hold the slug, and the other tests do not expect it.
  const removePage = () => payload.delete({ collection: 'slide-pages', where: { slug: { equals: 'many-slides' } }, overrideAccess: true })
  await removePage()
  await payload.create({
    collection: 'slide-pages',
    locale: 'th',
    data: { book: main.docs[0].id, slug: 'many-slides', locales: ['th'], slides: Array.from({ length: 12 }, () => ({ image, visible: true })) as never },
    overrideAccess: true,
  })
  try {
    await revalidatePublicCache()

    await page.goto('/many-slides/')
    await waitForSlides(page)
    await tapSlide(page)
    await thumbs(page).nth(3).click()
    await expect(items(page).nth(3)).toHaveClass(/is-selected/)
    const strip = page.locator('.promotion-nav .flickity-viewport')
    const offCentre = async (): Promise<number> => {
      const [stripBox, thumbBox] = await Promise.all([strip.boundingBox(), thumbs(page).nth(3).boundingBox()])
      if (!stripBox || !thumbBox) throw new Error('no strip or thumbnail box')
      return Math.abs(thumbBox.x + thumbBox.width / 2 - (stripBox.x + stripBox.width / 2))
    }
    await expect.poll(offCentre, { timeout: 5_000 }).toBeLessThan(4)
  } finally {
    await removePage()
    await revalidatePublicCache()
  }
})

test('promotion: dragging right from the first slide wraps to the last, without toggling the header', async ({ page }) => {
  await page.goto('/promotion/')
  await waitForSlides(page)
  const box = await page.locator('.promotion-list').boundingBox()
  if (!box) throw new Error('no slider box')
  // Ruling T5-3: the drag crosses the half-slide line, so the wrap does not depend on Embla's 170 ms flick window.
  await page.mouse.move(box.x + 100, box.y + 300)
  await page.mouse.down()
  await page.mouse.move(box.x + 800, box.y + 300, { steps: 12 })
  await page.mouse.up()
  await expect(items(page).nth(3)).toHaveClass(/is-selected/)
  await expect(page.locator('.header')).not.toHaveClass(/is-active/)
})

for (const width of [1440, 810]) {
  test(`knowledge: hotspots sit where the legacy CSS put them at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 })
    await page.goto('/coolyag/knowledge/')
    await waitForSlides(page)
    await tapSlide(page)
    await thumbs(page).nth(1).click()
    await expect(items(page).nth(1)).toHaveClass(/is-selected/)
    // Set-up (ruling T5-1): the thumbnail tap animates the slider, as Flickity did, so wait until slide 1 has settled.
    await expect
      .poll(async () => {
        const itemX = (await items(page).nth(1).boundingBox())?.x ?? Number.NaN
        const viewportX = (await page.locator('.promotion-list .flickity-viewport').boundingBox())?.x ?? Number.NaN
        return Math.abs(itemX - viewportX)
      })
      .toBeLessThan(0.5)
    const innerWidth = await page.evaluate(() => window.innerWidth)
    const scale = Math.min(1, innerWidth / 1200)
    const itemBox = await items(page).nth(1).boundingBox()
    const linkBox = await items(page).nth(1).locator('.promotion-link .promotion-link-item').nth(0).boundingBox()
    if (!itemBox || !linkBox) throw new Error('no boxes')
    expect(linkBox.x - itemBox.x).toBeCloseTo(102 * scale, 0)
    expect(linkBox.y - itemBox.y).toBeCloseTo(180 * scale, 0)
    expect(linkBox.width).toBeCloseTo(282 * scale, 0)
  })
}

test('knowledge: a hotspot opens its position page in the page language', async ({ page }) => {
  await page.goto('/coolyag/en/knowledge/')
  await waitForSlides(page)
  await tapSlide(page)
  await thumbs(page).nth(1).click()
  await expect(items(page).nth(1)).toHaveClass(/is-selected/)
  const link = items(page).nth(1).locator('.promotion-link-item').nth(0)
  await expect(link).toHaveAttribute('href', '/coolyag/en/position/armpits/')
  await link.click()
  await page.waitForURL('**/coolyag/en/position/armpits/')
})
