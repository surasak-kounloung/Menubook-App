import { expect, test, type Page } from '@playwright/test'

import { pickImage } from '@/lib/mediaUrl'

import { seedPublicFixtures, waitForHydration } from '../helpers/e2e'
import type { SeededSite } from '../helpers/publicSite'

let site: SeededSite
test.beforeAll(async ({}, testInfo) => {
  testInfo.setTimeout(180_000)
  site = await seedPublicFixtures()
})
const src = (name: string) => pickImage(site.media[name], 'slide')?.url
const dots = (page: Page) => page.locator('.section-banner-slide .banner-slide-list ol.flickity-page-dots li.dot')
const banners = (page: Page) => page.locator('.banner-slide-list.flickity-enabled .flickity-viewport .flickity-slider .banner-slide-item')

test('main home: background from the back office, banners with dots, image buttons', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('main.main.bg-home')).toHaveAttribute('style', new RegExp(`background-image:\\s*url\\("?${src('bg-main.jpg')}"?\\)`))
  await expect(banners(page)).toHaveCount(2)
  await expect(banners(page).locator('.banner-slide-img img').nth(0)).toHaveAttribute('src', src('banner-1.jpg') ?? '')
  await expect(dots(page)).toHaveCount(2)
  await expect(dots(page).nth(0)).toHaveClass(/is-selected/)
  const buttons = page.locator('.section-menu .menu-item a.menu-img')
  expect(await buttons.evaluateAll((links) => links.map((l) => l.getAttribute('href')))).toEqual(['/promotion/', '/reviews/'])
  await expect(buttons.nth(0).locator('img')).toHaveAttribute('src', src('btn-a.png') ?? '')
})

test('main home: a dot selects its banner', async ({ page }) => {
  await page.goto('/')
  await waitForHydration(page, '.section-banner-slide .flickity-page-dots li.dot')
  await dots(page).nth(1).click()
  await expect(dots(page).nth(1)).toHaveClass(/is-selected/)
  await expect(banners(page).nth(1)).toHaveClass(/is-selected/)
})

test('main home: banners advance every 6 seconds', async ({ page }) => {
  await page.goto('/')
  await waitForHydration(page, '.section-banner-slide .flickity-page-dots li.dot')
  await page.waitForTimeout(4_000)
  await expect(dots(page).nth(0)).toHaveClass(/is-selected/)
  await expect(dots(page).nth(1)).toHaveClass(/is-selected/, { timeout: 4_000 })
})

test('main home: the mouse over the banner pauses autoplay, leaving resumes it, a dot click stops it for good', async ({ page }) => {
  // A paused page clock, moved only by runFor, so the 6 second delay costs no real time.
  await page.clock.install()
  await page.clock.pauseAt(new Date(Date.now() + 1000))
  await page.goto('/')
  await waitForHydration(page, '.section-banner-slide .flickity-page-dots li.dot')
  const box = await page.locator('.banner-slide-list').boundingBox()
  if (!box) throw new Error('no banner box')
  const inside = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  const outside = { x: 2, y: box.y + box.height + 40 }

  await page.mouse.move(inside.x, inside.y)
  await page.clock.runFor(13_000)
  await expect(dots(page).nth(0)).toHaveClass(/is-selected/)

  await page.mouse.move(outside.x, outside.y)
  await page.clock.runFor(6_500)
  await expect(dots(page).nth(1)).toHaveClass(/is-selected/)

  await dots(page).nth(0).click()
  await expect(dots(page).nth(0)).toHaveClass(/is-selected/)
  await page.mouse.move(inside.x, inside.y)
  await page.mouse.move(outside.x, outside.y)
  await page.clock.runFor(13_000)
  await expect(dots(page).nth(0)).toHaveClass(/is-selected/)
})

test('main home: dragging past the last banner wraps to the first', async ({ page }) => {
  await page.goto('/')
  await waitForHydration(page, '.section-banner-slide .flickity-page-dots li.dot')
  await dots(page).nth(1).click()
  await expect(dots(page).nth(1)).toHaveClass(/is-selected/)
  // The dot click scrolls the page, and the fixed header would cover the banner's centre.
  await page.evaluate(() => window.scrollTo(0, 0))
  const box = await page.locator('.banner-slide-list').boundingBox()
  if (!box) throw new Error('no banner box')
  await page.mouse.move(box.x + box.width * 0.8, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height / 2, { steps: 10 })
  await page.mouse.up()
  await expect(dots(page).nth(0)).toHaveClass(/is-selected/)
})

test('main home in English: its own banners and buttons', async ({ page }) => {
  await page.goto('/en/')
  await expect(banners(page)).toHaveCount(1)
  await expect(page.locator('.section-menu .menu-item a.menu-img')).toHaveCount(1)
})

test('main home with a single banner: moving the mouse over the banner and away logs no error', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  await page.goto('/en/')
  await waitForHydration(page, '.banner-slide-list')
  await expect(page.locator('.banner-slide-list .flickity-slider')).toHaveAttribute('style', /translate3d/)
  await page.locator('.banner-slide-list').hover()
  await page.mouse.move(0, 0)
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)))
  expect(errors).toEqual([])
})

test('coolyag home: background image and three image buttons, the form in a new tab', async ({ page }) => {
  await page.goto('/coolyag/')
  await expect(page.locator('main.main')).not.toHaveClass(/bg-home/)
  await expect(page.locator('.section-menu .menu-wrapper img')).toHaveAttribute('src', src('bg-cool.jpg') ?? '')
  const buttons = page.locator('.section-menu .menu-item a.menu-img')
  await expect(buttons).toHaveCount(3)
  await expect(buttons.nth(1)).toHaveAttribute('href', 'https://docs.google.com/forms/d/TEST/viewform')
  await expect(buttons.nth(1)).toHaveAttribute('target', '_blank')
})

test('picolaser home: icon buttons with a two-part label, and no background block without an image', async ({ page }) => {
  await page.goto('/picolaser/')
  await expect(page.locator('.section-menu .menu-bg')).toHaveCount(0)
  const buttons = page.locator('.section-menu .menu-wrapper .menu-item a.menu-item-btn')
  await expect(buttons).toHaveCount(2)
  await expect(buttons.nth(0)).toHaveAttribute('href', '/picolaser/promotion/')
  await expect(buttons.nth(0).locator('.menu-item-img img')).toHaveAttribute('src', src('btn-a.png') ?? '')
  await expect(buttons.nth(0).locator('p')).toHaveText('โปรโมชั่นพิเศษ')
  await expect(buttons.nth(0).locator('p span')).toHaveText('พิเศษ')
})
