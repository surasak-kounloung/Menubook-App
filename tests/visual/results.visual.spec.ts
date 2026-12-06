import { readFileSync } from 'node:fs'
import path from 'node:path'

import { expect, test, type Page } from '@playwright/test'
import { parse } from 'node-html-parser'

import { APP_ORIGIN, LEGACY_ORIGIN, advance, finishTransitions, newAppContext, openForCapture } from './capture'

const LEGACY_ROOT = path.resolve('..')
const hasWordPressImages = Boolean(process.env.WP_UPLOADS_DIR)
const PAGES = ['/picolaser/reviews/', ...(hasWordPressImages ? ['/reviews/', '/en/reviews/'] : [])]

/** Characters that mean something in a regular expression: the legacy search builds its pattern from the text. */
const REGEX_SPECIAL = /[.*+?^${}()|[\]\\]/
const SKIPPED_FILTERS = ['filler-marionette-line']

type Scenario = { urlPath: string; title: string; skipReason?: string; act: (page: Page) => Promise<void> }

/** The filter options and the first tag of every review card, read from the legacy page's own markup. */
function scenariosOf(urlPath: string): Scenario[] {
  const root = parse(readFileSync(path.join(LEGACY_ROOT, ...urlPath.split('/').filter(Boolean), 'index.html'), 'utf8'))
  const scenarios: Scenario[] = [{ urlPath, title: 'all cards', act: async () => undefined }]

  root.querySelectorAll('.review-beforeafter-filter-item').forEach((item, index) => {
    const value = item.querySelector('input')?.getAttribute('value') ?? ''
    scenarios.push({
      urlPath,
      title: `filter ${value || `option ${index + 1}`}`,
      skipReason: SKIPPED_FILTERS.some((name) => value.includes(name)) ? `spec 5.4: the filter ${value} is a known difference from the legacy site` : undefined,
      act: async (page) => {
        // The panel slides in over 0.8 seconds of real time, so wait for it. Transitions stay on: the legacy Isotope
        // hides a card only when its `transitionend` fires.
        await page.locator('.review-beforeafter-bth-filter').click()
        await page.waitForTimeout(1000)
        await page.locator('.review-beforeafter-filter-item').nth(index).locator('input').check({ force: true })
        await page.locator('#btn-filter').click()
      },
    })
  })

  const firstTags = new Set(
    root
      .querySelectorAll('.review-beforeafter-item')
      .map((card) => card.querySelector('.review-beforeafter-item-tag-item')?.text.trim() ?? '')
      .filter((text) => text !== ''),
  )
  for (const text of firstTags) {
    scenarios.push({
      urlPath,
      title: `search ${text}`,
      skipReason: REGEX_SPECIAL.test(text) ? 'spec 5.4: a search text with regular expression characters is a known difference from the legacy site' : undefined,
      act: async (page) => {
        await page.locator('.review-beforeafter-search').fill(text)
        await page.locator('.review-beforeafter-search').press('Enter')
      },
    })
  }
  return scenarios
}

/** The tag texts of every card that is shown (`display` is not none and `opacity` is above 0.5), in order. */
async function shownCards(page: Page): Promise<string[]> {
  return page.locator('.review-beforeafter-item').evaluateAll((cards) =>
    cards
      .filter((card) => {
        const style = getComputedStyle(card)
        return style.display !== 'none' && Number(style.opacity) > 0.5
      })
      .map((card) =>
        Array.from(card.querySelectorAll('.review-beforeafter-item-tag-item'))
          .map((tag) => tag.textContent?.trim() ?? '')
          .join(' | '),
      ),
  )
}

for (const urlPath of PAGES) {
  for (const scenario of scenariosOf(urlPath)) {
    test(`${urlPath} shows the same cards: ${scenario.title}`, async ({ page, browser }) => {
      test.skip(Boolean(scenario.skipReason), scenario.skipReason)
      const appContext = await newAppContext(browser)
      const appPage = await appContext.newPage()
      await openForCapture(page, LEGACY_ORIGIN, urlPath, 1440)
      await openForCapture(appPage, APP_ORIGIN, urlPath, 1440)
      await advance(page, 500)
      await advance(appPage, 500)

      const shown: string[][] = []
      for (const target of [page, appPage]) {
        await scenario.act(target)
        await advance(target, 2000)
        await finishTransitions(target)
        shown.push(await shownCards(target))
      }
      await appContext.close()
      expect(shown[1], 'the cards of the app, in order').toEqual(shown[0])
    })
  }
}
