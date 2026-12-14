import { expect, test } from '@playwright/test'

import { seedPublicFixtures } from '../helpers/e2e'

test.beforeAll(async ({}, testInfo) => {
  testInfo.setTimeout(180_000)
  await seedPublicFixtures()
})

const css = (name: string) => `/assets/css/${name}.css`
const stylesheets = (page: import('@playwright/test').Page) =>
  page.locator('head link[rel="stylesheet"][href^="/assets/"]').evaluateAll((links) => links.map((l) => l.getAttribute('href')))

test('html lang follows the page language', async ({ page }) => {
  for (const [url, lang] of [['/', 'th'], ['/en/promotion/', 'en'], ['/coolyag/cn/position/armpits/', 'zh']]) {
    await page.goto(url)
    await expect(page.locator('html')).toHaveAttribute('lang', lang)
  }
})

test('each page type links the legacy stylesheets in the legacy order', async ({ page }) => {
  const cases: Array<[string, string[]]> = [
    ['/', [css('fonts'), css('carousel'), css('main'), css('home'), css('app')]],
    ['/coolyag/', [css('fonts'), css('main'), css('home-yag'), css('app')]],
    ['/picolaser/', [css('fonts'), css('main'), css('home-picolaser'), css('app')]],
    ['/promotion/', [css('fonts'), css('carousel'), css('main'), css('promotion'), css('app')]],
    ['/reviews/', [css('fonts'), css('main'), css('reviews'), css('app')]],
    ['/coolyag/position/armpits/', [css('fonts'), css('main'), css('position'), css('app')]],
    ['/coolyag/evaluation-form/', [css('fonts'), css('main'), css('app')]],
  ]
  for (const [url, expected] of cases) {
    await page.goto(url)
    expect(await stylesheets(page), url).toEqual(expected)
  }
})

test('head carries the title, description and canonical of the page', async ({ page }) => {
  await page.goto('/en/promotion/')
  await expect(page).toHaveTitle('โปรโมชั่นเดือนนี้')
  await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', 'Default description')
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://menubook.example.com/en/promotion/')
})

const FAVICON = '/assets/images/favicon-vsq.ico'
const iconLinks = (page: import('@playwright/test').Page) =>
  page.locator('head link[rel~="icon"], head link[rel="apple-touch-icon"]').evaluateAll((links) =>
    links.map((l) => `${l.getAttribute('rel')} ${l.getAttribute('href')}`),
  )

test('every page type shows the V Square favicon', async ({ page }) => {
  for (const url of ['/', '/en/promotion/', '/reviews/', '/coolyag/position/armpits/', '/coolyag/evaluation-form/', '/no-such-book/']) {
    await page.goto(url)
    expect(await iconLinks(page), url).toEqual([`icon ${FAVICON}`])
  }
})

test('/favicon.ico answers with the V Square icon', async ({ request }) => {
  const [direct, icon] = await Promise.all([request.get('/favicon.ico'), request.get(FAVICON)])
  expect(direct.status()).toBe(200)
  expect(icon.status()).toBe(200)
  expect(await direct.body()).toEqual(await icon.body())
})

test('slide pages turn off zoom; other pages keep it', async ({ page }) => {
  await page.goto('/promotion/')
  await expect(page.locator('meta[name="viewport"]')).toHaveAttribute('content', /user-scalable=no/)
  await page.goto('/')
  await expect(page.locator('meta[name="viewport"]')).not.toHaveAttribute('content', /user-scalable/)
})

test('body names the page type, book and language', async ({ page }) => {
  await page.goto('/coolyag/en/position/armpits/')
  const body = page.locator('body')
  await expect(body).toHaveAttribute('data-page-type', 'position')
  await expect(body).toHaveAttribute('data-book', 'coolyag')
  await expect(body).toHaveAttribute('data-locale', 'en')
})

test('header: logo, language buttons and nav of the page language', async ({ page }) => {
  await page.goto('/coolyag/en/position/armpits/')
  await expect(page.locator('.header .header-logo a')).toHaveAttribute('href', '/coolyag/en/')
  const languages = page.locator('.header-menu-language a.btn-language')
  await expect(languages).toHaveText(['TH', 'EN', 'CN'])
  expect(await languages.evaluateAll((links) => links.map((l) => l.getAttribute('href')))).toEqual([
    '/coolyag/position/armpits/',
    '/coolyag/en/position/armpits/',
    '/coolyag/cn/position/armpits/',
  ])
  await expect(page.locator('.btn-language.active')).toHaveText('EN')
  const nav = page.locator('.header-navigation li a')
  await expect(nav).toHaveText(['Home', 'Promotion', 'Evaluation', 'Knowledge'])
  await expect(page.locator('.header-navigation li a.active')).toHaveText('Home')
  await expect(nav.nth(2)).toHaveAttribute('target', '_blank')
  await expect(nav.nth(1)).not.toHaveAttribute('target', /.*/)
})

test('the menu button opens and closes the nav', async ({ page }) => {
  await page.goto('/coolyag/')
  const toggle = page.locator('.header-navigation-toggle-icon')
  const nav = page.locator('.header-navigation')
  await toggle.click()
  await expect(toggle).toHaveClass(/\bactive\b/)
  await expect(nav).toHaveClass(/\bis-open\b/)
  await toggle.click()
  await expect(toggle).not.toHaveClass(/\bactive\b/)
  await expect(nav).not.toHaveClass(/\bis-open\b/)
})

test('internal links load a full page', async ({ page }) => {
  await page.goto('/coolyag/')
  await page.evaluate(() => Reflect.set(window, '__sameDocument', true))
  await page.locator('.header-navigation-toggle-icon').click()
  await page.locator('.header-navigation a', { hasText: 'โปรโมชั่น' }).click()
  await page.waitForURL('**/coolyag/promotion/')
  expect(await page.evaluate(() => Reflect.get(window, '__sameDocument'))).toBeUndefined()
})

test('position page: image, and the back button goes back', async ({ page }) => {
  await page.goto('/coolyag/en/knowledge/')
  await page.goto('/coolyag/en/position/armpits/')
  await expect(page.locator('.section-position .position-img img')).toHaveAttribute('src', /^\/media\//)
  await expect(page.locator('.position-back-btn')).toHaveText('Go Back')
  await page.locator('.position-back-btn').click()
  await page.waitForURL('**/coolyag/en/knowledge/')
})

test('form page posts to Google Forms, says so and clears the form', async ({ page }) => {
  let posted = ''
  await page.route('https://docs.google.com/forms/u/0/d/e/TEST/formResponse', async (route) => {
    posted = route.request().postData() ?? ''
    await route.fulfill({ status: 200, body: '' })
  })
  await page.goto('/coolyag/evaluation-form/')
  await expect(page.locator('main.main')).toHaveAttribute('style', /padding-top:\s*160px/)
  await expect(page.locator('.evaluation .evaluation-title')).toHaveText('รบกวนประเมินความประทับใจ')
  await page.fill('#field-1', 'HN123')
  await page.selectOption('select[name="entry.1891674279"]', '2')
  const dialog = page.waitForEvent('dialog')
  await page.click('#googleForm button[type="submit"]', { noWaitAfter: true })
  const shown = await dialog
  expect(shown.message()).toBe('Your response has been recorded.')
  await shown.accept()
  expect(posted).toContain('entry.657383325')
  expect(posted).toContain('HN123')
  await expect(page.locator('#field-1')).toHaveValue('')
})

test('form page reports a failed send', async ({ page }) => {
  await page.route('https://docs.google.com/forms/u/0/d/e/TEST/formResponse', (route) => route.abort())
  await page.goto('/coolyag/evaluation-form/')
  const dialog = page.waitForEvent('dialog')
  await page.click('#googleForm button[type="submit"]', { noWaitAfter: true })
  const shown = await dialog
  expect(shown.message()).toBe('There was an error submitting your response.')
  await shown.accept()
})

test('form page header is the standard coolyag header', async ({ page }) => {
  await page.goto('/coolyag/evaluation-form/')
  await expect(page.locator('.header .header-logo a')).toHaveAttribute('href', '/coolyag/')
  await expect(page.locator('.header-navigation li a')).toHaveText(['หน้าแรก', 'โปรโมชั่น', 'แบบประเมิน', 'ความรู้เรื่องเลเซอร์ขน'])
})

test('unknown and malformed paths answer 404 in the Thai shell', async ({ page, request }) => {
  for (const url of ['/nope/', '/%E0%A4%A/', '/coolyag/position/armpits/extra/']) {
    expect((await request.get(url)).status(), url).toBe(404)
  }
  await page.goto('/nope/')
  await expect(page.locator('html')).toHaveAttribute('lang', 'th')
})

test('a missing page leads to the home of the book and the language of its URL', async ({ page }) => {
  const cases = [
    ['/nope/', '/'],
    ['/en/nope/', '/en/'],
    ['/coolyag/nope/', '/coolyag/'],
    ['/coolyag/cn/position/nope/', '/coolyag/cn/'],
    ['/no-such-book/promotion/', '/'],
  ]
  for (const [url, home] of cases) {
    await page.goto(url)
    await expect(page.getByRole('heading', { name: 'ไม่พบหน้าที่คุณกำลังหา' }), url).toBeVisible()
    await expect(page.getByRole('link', { name: 'กลับหน้าแรก' }), url).toHaveAttribute('href', home)
    await expect(page, url).toHaveTitle('ไม่พบหน้านี้')
  }
})

test('the back button of a missing page returns to the page before it, or home when there is none', async ({ page }) => {
  await page.goto('/coolyag/')
  await page.goto('/coolyag/nope/')
  await page.getByRole('button', { name: 'ย้อนกลับ' }).click()
  await expect(page).toHaveURL(/\/coolyag\/$/)

  const opened = page.waitForEvent('popup')
  await page.evaluate(() => void window.open('/coolyag/en/nope/'))
  const tab = await opened
  await tab.getByRole('button', { name: 'ย้อนกลับ' }).click()
  await expect(tab).toHaveURL(/\/coolyag\/en\/$/)
})

test('a missing page fits every screen and shows its buttons without scrolling', async ({ page }) => {
  for (const [width, height] of [[390, 844], [844, 390], [360, 640], [820, 1180], [1180, 820], [1440, 860]]) {
    await page.setViewportSize({ width, height })
    await page.goto('/nope/')
    const size = `${width}x${height}`
    await expect(page.getByRole('link', { name: 'กลับหน้าแรก' }), size).toBeInViewport({ ratio: 1 })
    await expect(page.getByRole('button', { name: 'ย้อนกลับ' }), size).toBeInViewport({ ratio: 1 })
    const art = (await page.locator('.not-found-art').boundingBox())!
    expect(art.x, size).toBeGreaterThanOrEqual(0)
    expect(art.x + art.width, size).toBeLessThanOrEqual(width)
    expect(art.y, size).toBeGreaterThanOrEqual(0)
  }
})

// The browser draws a 404 itself (Next.js sends an empty page), so nothing may show before the stylesheets are there.
test('a missing page never shows without its styles', async ({ page }) => {
  await page.route('**/assets/css/*.css', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1200))
    await route.continue()
  })
  await page.addInitScript(() => {
    const seen: string[] = []
    Object.assign(window, { seen })
    const look = () => {
      const heading = document.querySelector('h1')
      if (heading) seen.push(getComputedStyle(heading).color)
      requestAnimationFrame(look)
    }
    look()
  })
  await page.goto('/nope/')
  await expect(page.getByRole('heading')).toBeVisible()
  const colours = await page.evaluate(() => [...new Set((window as unknown as { seen: string[] }).seen)])
  expect(colours).toEqual(['rgb(255, 255, 255)'])
})

test('a page that exists carries nothing of the missing page', async ({ request }) => {
  expect(await (await request.get('/promotion/')).text()).not.toContain('not-found-')
})

test('every image on the public pages comes from this site', async ({ page }) => {
  for (const url of ['/', '/coolyag/', '/picolaser/', '/promotion/', '/reviews/', '/coolyag/knowledge/', '/coolyag/position/armpits/', '/coolyag/evaluation-form/']) {
    await page.goto(url)
    const sources = await page.locator('img[src]').evaluateAll((imgs) => imgs.map((img) => img.getAttribute('src') ?? ''))
    for (const src of sources) expect(src, url).toMatch(/^\/(media|assets)\//)
  }
})
