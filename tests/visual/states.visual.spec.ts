import { expect, test, type Page } from '@playwright/test'

import { APP_ORIGIN, LEGACY_ORIGIN, WIDTHS, advance, finishTransitions, newAppContext, openForCapture, settle, shootAndCompare } from './capture'

const hasWordPressImages = Boolean(process.env.WP_UPLOADS_DIR)

/** What the actions need from the legacy page, so that both sites get the very same input. */
type Context = { firstTag: string }
type State = { name: string; urlPath: string; needsWordPressImages?: boolean; act: (page: Page, context: Context) => Promise<void> }

const showBar = async (page: Page): Promise<void> => {
  const size = page.viewportSize()
  await page.mouse.click((size?.width ?? 1440) / 2, 500)
}
const openMenu = (page: Page) => page.locator('.header-navigation-toggle-icon').click()
const openFilterPanel = (page: Page) => page.locator('.review-beforeafter-bth-filter').click()
const filterByFirstOption = async (page: Page): Promise<void> => {
  // The panel slides in over 0.8 seconds of real time, so wait for it. Transitions stay on: the legacy Isotope hides
  // a card only when its `transitionend` fires.
  await openFilterPanel(page)
  await page.waitForTimeout(1000)
  await page.locator('.review-beforeafter-filter-item input').first().check({ force: true })
  await page.locator('#btn-filter').click()
}
const searchFirstTag = async (page: Page, context: Context): Promise<void> => {
  await page.locator('.review-beforeafter-search').fill(context.firstTag)
  await page.locator('.review-beforeafter-search').press('Enter')
}
const openPopup = (page: Page) => page.locator('.review-beforeafter-item').first().locator('.review-beforeafter-btn').click()

const STATES: State[] = [
  { name: 'menu', urlPath: '/', act: openMenu },
  { name: 'menu', urlPath: '/coolyag/', act: openMenu },
  { name: 'menu', urlPath: '/picolaser/', act: openMenu },
  { name: 'bar', urlPath: '/promotion/', act: showBar },
  {
    name: 'slide3',
    urlPath: '/promotion/',
    act: async (page) => {
      await showBar(page)
      await page.locator('.promotion-nav-item').nth(2).click()
    },
  },
  {
    name: 'slide4',
    urlPath: '/coolyag/knowledge/',
    act: async (page) => {
      await showBar(page)
      await page.locator('.promotion-nav-item').nth(3).click()
    },
  },
  { name: 'filter-panel', urlPath: '/picolaser/reviews/', act: openFilterPanel },
  { name: 'filtered', urlPath: '/picolaser/reviews/', act: filterByFirstOption },
  { name: 'searched', urlPath: '/picolaser/reviews/', act: searchFirstTag },
  { name: 'popup', urlPath: '/picolaser/reviews/', act: openPopup },
  ...['/reviews/', '/en/reviews/'].flatMap((urlPath) => [
    { name: 'filtered', urlPath, needsWordPressImages: true, act: filterByFirstOption },
    { name: 'searched', urlPath, needsWordPressImages: true, act: searchFirstTag },
    { name: 'popup', urlPath, needsWordPressImages: true, act: openPopup },
  ]),
]

for (const state of STATES) {
  for (const width of WIDTHS) {
    test(`${state.urlPath} ${state.name} at ${width}px looks like the legacy page`, async ({ page, browser }) => {
      test.skip(
        Boolean(state.needsWordPressImages) && !hasWordPressImages,
        'its images exist only on the WordPress server; set WP_UPLOADS_DIR to a copy of its wp-content/uploads folder',
      )
      const appContext = await newAppContext(browser)
      const appPage = await appContext.newPage()
      await openForCapture(page, LEGACY_ORIGIN, state.urlPath, width)
      await openForCapture(appPage, APP_ORIGIN, state.urlPath, width)
      await advance(page, 500)
      await advance(appPage, 500)

      const firstTag = state.urlPath.endsWith('reviews/') ? ((await page.locator('.review-beforeafter-item-tag-item').first().textContent())?.trim() ?? '') : ''
      for (const target of [page, appPage]) {
        await state.act(target, { firstTag })
        // The slides and the loader stop within two seconds.
        await advance(target, 2000)
        await finishTransitions(target)
        await settle(target)
      }

      const pair = await shootAndCompare(page, appPage, state.urlPath, width, state.name)
      expect.soft(pair.sameSize, `page height differs; diff image ${pair.diffImage}`).toBe(true)
      expect.soft(pair.ratio, `different pixels; diff image ${pair.diffImage}`).toBeLessThanOrEqual(pair.maxRatio)
      await appContext.close()
    })
  }
}
