import { test, expect } from '@playwright/test'

import { loginAs, seedAdminFixtures, waitForHydration } from '../helpers/e2e'

// Width over height of the image file itself, once it has loaded.
const naturalRatio = (img: import('@playwright/test').Locator) =>
  img.evaluate(async (el: HTMLImageElement) => {
    await el.decode()
    return el.naturalWidth / el.naturalHeight
  })

test.describe('Back office shell', () => {
  let fixtures: Awaited<ReturnType<typeof seedAdminFixtures>>

  test.beforeAll(async () => {
    fixtures = await seedAdminFixtures()
  })

  test('login page shows the logo on dark blue', async ({ page }) => {
    await page.goto('/vsq-backoffice/login')
    const logo = page.locator('img[src="/assets/images/logo-vsq.png"]').first()
    await expect(logo).toBeVisible()
    const logoSize = (await logo.boundingBox())!
    expect(logoSize.width).toBeLessThanOrEqual(136)
    // The logo keeps its own proportions (it is not stretched to fill a fixed box).
    expect(logoSize.width / logoSize.height).toBeCloseTo(await naturalRatio(logo), 1)
    const bg = await page.locator('.template-minimal').evaluate((el) => getComputedStyle(el).backgroundColor)
    expect(bg).toBe('rgb(31, 63, 107)')

    // The logo sits on the blue page above the white card, never inside a white box.
    const card = page.locator('.template-minimal form.login__form')
    await expect(card).toBeVisible()
    expect(await card.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(255, 255, 255)')
    const logoBox = (await logo.boundingBox())!
    const cardBox = (await card.boundingBox())!
    expect(logoBox.y + logoBox.height).toBeLessThanOrEqual(cardBox.y)
    const whiteAncestors = await logo.evaluate((el) => {
      const found: string[] = []
      for (let node = el.parentElement; node && !node.classList.contains('template-minimal'); node = node.parentElement) {
        if (getComputedStyle(node).backgroundColor === 'rgb(255, 255, 255)') found.push(node.className)
      }
      return found
    })
    expect(whiteAncestors).toEqual([])
  })

  const nearestBackdrop = (logo: import('@playwright/test').Locator) =>
    logo.evaluate((el) => {
      for (let node = el.parentElement; node; node = node.parentElement) {
        const bg = getComputedStyle(node).backgroundColor
        if (bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') return bg
      }
      return null
    })

  test('the logo always has a navy backdrop (login and verify pages)', async ({ page }) => {
    await page.goto('/vsq-backoffice/login')
    const logo = page.locator('img[src="/assets/images/logo-vsq.png"]').first()
    await expect(logo).toBeVisible()
    expect(await nearestBackdrop(logo)).toBe('rgb(31, 63, 107)')

    await page.goto('/vsq-backoffice/users/verify/x')
    const verifyLogo = page.locator('.template-minimal img[src="/assets/images/logo-vsq.png"]').first()
    await expect(verifyLogo).toBeVisible()
    expect(await nearestBackdrop(verifyLogo)).toBe('rgb(31, 63, 107)')
  })

  test('other minimal-template pages keep a white card with dark text', async ({ page }) => {
    await page.goto('/vsq-backoffice/forgot')
    const heading = page.locator('.template-minimal h1').first()
    await expect(heading).toBeVisible()
    const wrap = page.locator('.template-minimal__wrap')
    expect(await wrap.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(255, 255, 255)')
    const [r, g, b] = (await heading.evaluate((el) => getComputedStyle(el).color)).match(/\d+/g)!.map(Number)
    expect((r + g + b) / 3).toBeLessThan(100)
  })

  // Every element that shows text, in the font stack it renders with. Anything not led by Noto Sans Thai is listed.
  const textNotInNotoSansThai = (page: import('@playwright/test').Page) =>
    page.evaluate(() => {
      const offenders = new Set<string>()
      for (const el of Array.from(document.body.querySelectorAll<HTMLElement>('*'))) {
        if (!el.getClientRects().length) continue
        const ownText = Array.from(el.childNodes).some((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim())
        const isField = el.matches('input:not([type=hidden]), textarea, select, button')
        if (!ownText && !isField) continue
        const family = getComputedStyle(el).fontFamily
        if (!/^"?Noto Sans Thai"?,/.test(family)) offenders.add(`${el.tagName.toLowerCase()}.${el.className}: ${family}`)
      }
      return [...offenders]
    })

  test('the whole back office uses Noto Sans Thai, served from this site', async ({ page }) => {
    const fontRequests: string[] = []
    page.on('request', (req) => {
      if (req.resourceType() === 'font') fontRequests.push(req.url())
    })

    await page.goto('/vsq-backoffice/login')
    await expect(page.locator('form.login__form')).toBeVisible()
    expect(await textNotInNotoSansThai(page)).toEqual([])

    await loginAs(page, fixtures.adminEmail, fixtures.password)
    expect(await textNotInNotoSansThai(page)).toEqual([])

    await page.goto(`/vsq-backoffice/collections/slide-pages/${fixtures.slidePageId}`)
    await waitForHydration(page, '.slide-card__switch')
    expect(await textNotInNotoSansThai(page)).toEqual([])

    // The Thai and Latin faces really load, at the weights the admin uses (no faked bold).
    const loaded = await page.evaluate(async () => {
      const faces = await Promise.all([
        document.fonts.load('400 16px "Noto Sans Thai"', 'ภาษาไทย'),
        document.fonts.load('700 16px "Noto Sans Thai"', 'Menubook'),
      ])
      return faces.map((list) => list.map((f) => `${f.family.replace(/"/g, '')}|${f.weight}|${f.status}`))
    })
    expect(loaded).toEqual([['Noto Sans Thai|100 900|loaded'], ['Noto Sans Thai|100 900|loaded']])
    // No font comes from Google or any other site. (`next dev` adds its own overlay font, also from this site.)
    const origin = new URL(page.url()).origin
    expect(fontRequests.filter((url) => new URL(url).origin !== origin)).toEqual([])
    expect(fontRequests.some((url) => new URL(url).pathname.startsWith('/assets/fonts/noto-sans-thai/'))).toBe(true)
  })

  test('toast notifications use Noto Sans Thai too', async ({ page }) => {
    await loginAs(page, fixtures.adminEmail, fixtures.password)
    await page.goto(`/vsq-backoffice/collections/slide-pages/${fixtures.slidePageId}`)
    await waitForHydration(page, '.slide-card__switch')
    await page.locator('.slide-card').first().locator('.slide-card__switch').click()
    await page.locator('#action-save').click()
    await expect(page.locator('[data-sonner-toast]').first()).toBeVisible()
    expect(await textNotInNotoSansThai(page)).toEqual([])

    await page.reload() // the toast of the save is gone
    await waitForHydration(page, '.logout-button')
    await page.locator('.logout-button').click()
    await expect(page).toHaveURL(/\/vsq-backoffice\/login/)
    await expect(page.locator('[data-sonner-toast]', { hasText: 'ออกจากระบบเรียบร้อยแล้ว' })).toBeVisible()
    expect(await textNotInNotoSansThai(page)).toEqual([])
  })

  test('the back office shows the V Square favicon, not the Payload one', async ({ page }) => {
    const iconLinks = () =>
      page.locator('head link[rel~="icon"], head link[rel="apple-touch-icon"]').evaluateAll((links) => links.map((l) => l.getAttribute('href')))
    await page.goto('/vsq-backoffice/login')
    await expect(page.locator('form.login__form')).toBeVisible()
    expect(await iconLinks()).toEqual(['/assets/images/favicon-vsq.ico'])
    // After the in-app move from the login page, Next.js puts the new page's head tags in a moment later.
    await loginAs(page, fixtures.adminEmail, fixtures.password)
    await expect.poll(iconLinks).toEqual(['/assets/images/favicon-vsq.ico'])
    await page.reload()
    expect(await iconLinks()).toEqual(['/assets/images/favicon-vsq.ico'])
  })

  test('admin uses the light theme and the nav brand', async ({ page }) => {
    await loginAs(page, fixtures.adminEmail, fixtures.password)
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
    await expect(page.locator('nav.nav__wrap').getByRole('link', { name: /Menubook/ })).toHaveAttribute('href', '/vsq-backoffice')
    const navBg = await page.locator('.nav').evaluate((el) => getComputedStyle(el).backgroundColor)
    expect(navBg).toBe('rgb(31, 63, 107)')
    // The group headings (เนื้อหา, คลังรูป, ระบบ) are muted against the menu items.
    await expect(page.locator('.nav-group__label').first()).toHaveCSS('opacity', '0.7')
  })

  test('the header has a log-out button, in view at every width, that ends the session', async ({ page }) => {
    await loginAs(page, fixtures.adminEmail, fixtures.password)
    const logout = page.locator('.app-header').getByRole('link', { name: 'ออกจากระบบ' })
    // Payload folds the menu (and the log-out button in it) away up to 1440px, so the header must show the button there too.
    for (const { width, label } of [
      { width: 1600, label: true },
      { width: 1366, label: true },
      { width: 900, label: true },
      { width: 390, label: false },
    ]) {
      await page.setViewportSize({ width, height: 700 })
      for (const url of ['/vsq-backoffice', `/vsq-backoffice/collections/slide-pages/${fixtures.slidePageId}`]) {
        await page.goto(url)
        await waitForHydration(page, '.logout-button')
        await expect(logout).toBeInViewport({ ratio: 1 })
        await expect(logout.locator('.logout-button__label')).toBeVisible({ visible: label })
        // Nothing in the header covers it or cuts it off, and it leaves the flags and the account picture whole.
        const flags = ['th', 'en', 'cn'].map((code) => `.locale-flags__item[data-locale="${code}"]`)
        for (const selector of ['.logout-button', ...flags, '.app-header__account']) {
          const uncovered = await page.locator(selector).evaluate((el) => {
            const { left, right, top, bottom } = el.getBoundingClientRect()
            return [0.1, 0.3, 0.5, 0.7, 0.9].every((at) =>
              el.contains(document.elementFromPoint(left + (right - left) * at, (top + bottom) / 2)),
            )
          })
          expect(uncovered, `${selector} at ${width}px on ${url}`).toBe(true)
        }
      }
    }

    await logout.click()
    await expect(page).toHaveURL(/\/vsq-backoffice\/login/)
    // The session is really over: the back office asks for the password again.
    await page.goto('/vsq-backoffice')
    await expect(page).toHaveURL(/\/vsq-backoffice\/login/)
    await expect(page.locator('form.login__form')).toBeVisible()
  })

  test('the menu ends with a log-out button, icon and text, that ends the session', async ({ page }) => {
    await page.setViewportSize({ width: 1600, height: 900 }) // wider than 1440px: Payload leaves the menu open
    await loginAs(page, fixtures.adminEmail, fixtures.password)
    await waitForHydration(page, '.nav__log-out')
    const logout = page.locator('.nav').getByRole('link', { name: 'ออกจากระบบ' })
    await expect(logout).toHaveCount(1)
    await expect(logout).toHaveText('ออกจากระบบ')
    await expect(logout).toBeInViewport({ ratio: 1 })
    // It reads as a button: a filled, outlined box as wide as the menu items, below the last of them.
    await expect(logout).toHaveCSS('background-color', 'rgba(255, 255, 255, 0.1)')
    await expect(logout).toHaveCSS('border-top-width', '1px')
    await expect(logout).toHaveCSS('color', 'rgb(255, 255, 255)')
    const button = (await logout.boundingBox())!
    const lastItem = (await page.locator('.nav .nav__link').last().boundingBox())!
    const menu = (await page.locator('nav.nav__wrap').boundingBox())!
    expect(button.width).toBeCloseTo(menu.width, 0)
    expect(button.y).toBeGreaterThan(lastItem.y + lastItem.height)

    await logout.click()
    await expect(page).toHaveURL(/\/vsq-backoffice\/login/)
    await page.goto('/vsq-backoffice')
    await expect(page).toHaveURL(/\/vsq-backoffice\/login/)
  })

  test('while logging out, the swan floats on moving water', async ({ page }) => {
    await loginAs(page, fixtures.adminEmail, fixtures.password)
    // The page is gone in a moment: hold the server's answer to look at it.
    let release = () => {}
    const held = new Promise<void>((resolve) => (release = resolve))
    await page.route('**/api/users/logout**', async (route) => {
      await held
      await route.continue()
    })
    await waitForHydration(page, '.logout-button')
    await page.locator('.logout-button').click()
    const overlay = page.locator('.logout .loading-overlay')
    const text = overlay.locator('.loading-overlay__text')
    await expect(text).toHaveText('กำลังออกจากระบบ...')

    for (const size of [{ width: 1366, height: 768 }, { width: 390, height: 760 }]) {
      await page.setViewportSize(size)
      const look = await overlay.evaluate((el) => {
        const swan = getComputedStyle(el, '::before')
        const sky = getComputedStyle(el, '::after')
        const waves = Array.from(el.querySelectorAll('.loading-overlay__bar')).map((bar) => getComputedStyle(bar))
        return {
          logo: swan.backgroundImage,
          swanBottom: el.getBoundingClientRect().height - parseFloat(swan.bottom),
          sky: `${sky.backgroundImage.split('(')[0]} ${sky.opacity}`,
          waves: waves.filter((wave) => wave.display !== 'none').map((wave) => wave.animationName),
        }
      })
      expect(look.logo).toContain('/assets/images/logo-vsq.png')
      expect(look.sky).toBe('linear-gradient 1') // opaque: nothing of the empty white card behind it shows through
      expect(look.waves).toEqual(['mb-wave', 'mb-wave', 'mb-wave'])
      // The water fills the width and reaches the bottom; the swan sits in its surface, the text is under water.
      const water = (await overlay.locator('.loading-overlay__bars').boundingBox())!
      expect([water.x, water.width, Math.round(water.y + water.height)]).toEqual([0, size.width, size.height])
      expect(look.swanBottom).toBeGreaterThan(water.y)
      const textBox = (await text.boundingBox())!
      expect(textBox.y).toBeGreaterThan(look.swanBottom)
      await expect(text).toBeInViewport({ ratio: 1 })
      await expect(text).toHaveCSS('color', 'rgb(255, 255, 255)')
    }

    // Staff who turned animations off in their system get a still picture.
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await expect(overlay.locator('.loading-overlay__bar').first()).toHaveCSS('animation-name', 'none')

    release()
    await expect(page).toHaveURL(/\/vsq-backoffice\/login/)
    await expect(page.locator('form.login__form')).toBeVisible()
  })

  test('opening /vsq-backoffice/logout by its address shows no flash of white', async ({ page }) => {
    await loginAs(page, fixtures.adminEmail, fixtures.password)
    let release = () => {}
    const held = new Promise<void>((resolve) => (release = resolve))
    await page.route('**/api/users/logout**', async (route) => {
      await held
      await route.continue()
    })
    await page.goto('/vsq-backoffice/logout')
    // Payload takes the whole page away until it has asked the server who is logged in.
    await expect(page.locator('.template-minimal')).toHaveCount(0)
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(31, 63, 107)')
    expect((await page.locator('body').boundingBox())!.height).toBe(page.viewportSize()!.height)
    release()
    await expect(page).toHaveURL(/\/vsq-backoffice\/login/)
    await expect(page.locator('form.login__form')).toBeVisible()
  })

  test('logging out with unsaved changes asks first', async ({ page }) => {
    await loginAs(page, fixtures.adminEmail, fixtures.password)
    await page.goto(`/vsq-backoffice/collections/slide-pages/${fixtures.slidePageId}`)
    await waitForHydration(page, '.logout-button')
    await page.fill('#field-slug', 'promotion-x') // any edit makes the form modified
    await page.locator('.logout-button').click()
    await expect(page.getByText('ออกโดยไม่บันทึก')).toBeVisible()
    await page.getByRole('button', { name: 'อยู่หน้านี้ต่อ' }).click()
    await expect(page.locator('#field-slug')).toHaveValue('promotion-x')
    // Still logged in, and nothing was saved.
    await page.reload()
    await expect(page.locator('#field-slug')).toHaveValue('promotion')
  })

  test("the save button keeps Payload's disabled look until something changes", async ({ page }) => {
    await loginAs(page, fixtures.adminEmail, fixtures.password)
    await page.goto(`/vsq-backoffice/collections/slide-pages/${fixtures.slidePageId}`)
    await waitForHydration(page, '.slide-card__switch')
    const save = page.locator('#action-save')
    await expect(save).toBeDisabled()
    // "+ เพิ่มสไลด์" is an enabled primary button, in the brand blue.
    const blue = await page.locator('.slide-cards__add').evaluate((el) => getComputedStyle(el).backgroundColor)
    expect(blue).toBe('rgb(47, 111, 208)')
    await expect(save).not.toHaveCSS('background-color', blue)
    await page.locator('.slide-card').first().locator('.slide-card__switch').click()
    await expect(save).toBeEnabled()
    await expect(save).toHaveCSS('background-color', blue)
  })

  test('the header icon shows the whole logo, and the open menu item is lighter blue', async ({ page }) => {
    await loginAs(page, fixtures.adminEmail, fixtures.password)
    await page.goto(`/vsq-backoffice/collections/slide-pages/${fixtures.slidePageId}`)

    // graphics.Icon: the logo shown 28px high, in its own proportions, in its navy box, not squeezed into Payload's 18px home link.
    const icon = page.locator('.step-nav__home img[src="/assets/images/logo-vsq.png"]')
    await expect(icon).toBeVisible()
    const box = (await icon.boundingBox())!
    expect(box.height).toBe(28)
    expect(box.width).toBeCloseTo(28 * (await naturalRatio(icon)), 0)

    // Payload marks the open collection with an indicator element inside its menu item, not with an `active` class.
    const background = (id: string) => page.locator(id).evaluate((el) => getComputedStyle(el).backgroundColor)
    expect(await background('#nav-slide-pages')).toBe('rgba(91, 173, 255, 0.28)')
    expect(await background('#nav-books')).toBe('rgba(0, 0, 0, 0)')
  })

  test('the flag bar replaces the language menu on every admin page', async ({ page }) => {
    await loginAs(page, fixtures.adminEmail, fixtures.password)
    for (const url of ['/vsq-backoffice', '/vsq-backoffice/collections/reviews', `/vsq-backoffice/collections/slide-pages/${fixtures.slidePageId}`]) {
      await page.goto(url)
      await expect(page.locator('.locale-flags__item')).toHaveCount(3)
      await expect(page.locator('.app-header__localizer')).toBeHidden()
      await expect(page.locator('.locale-flags__item[aria-current="true"]')).toHaveAttribute('data-locale', 'th')
    }
  })

  test('a flag switches the language', async ({ page }) => {
    await loginAs(page, fixtures.adminEmail, fixtures.password)
    await page.goto(`/vsq-backoffice/collections/slide-pages/${fixtures.slidePageId}`)
    await waitForHydration(page, '.locale-flags__item[data-locale="en"]')
    await page.locator('.locale-flags__item[data-locale="en"]').click()
    await expect(page).toHaveURL(/[?&]locale=en/)
    await expect(page.locator('.locale-flags__item[aria-current="true"]')).toHaveAttribute('data-locale', 'en')
  })

  test('switching language with unsaved changes asks first', async ({ page }) => {
    await loginAs(page, fixtures.adminEmail, fixtures.password)
    await page.goto(`/vsq-backoffice/collections/slide-pages/${fixtures.slidePageId}`)
    await page.fill('#field-slug', 'promotion-x') // any edit makes the form modified
    await page.locator('.locale-flags__item[data-locale="cn"]').click()
    await expect(page.getByText('ออกโดยไม่บันทึก')).toBeVisible()
    await page.getByRole('button', { name: 'อยู่หน้านี้ต่อ' }).click()
    await expect(page).not.toHaveURL(/locale=cn/)
    await expect(page.locator('#field-slug')).toHaveValue('promotion-x')
    await page.locator('.locale-flags__item[data-locale="cn"]').click()
    await page.getByRole('button', { name: 'ออกจากหน้านี้' }).click()
    await expect(page).toHaveURL(/[?&]locale=cn/)
  })

  test('the dashboard opens with the slide pages', async ({ page }) => {
    await loginAs(page, fixtures.editorEmail, fixtures.password)
    const card = page.locator('.slide-overview__card').first()
    await expect(page.locator('.slide-overview').getByRole('heading', { name: 'หน้าสไลด์' })).toBeVisible()
    await expect(card).toContainText('promotion (main)')
    await expect(card).toContainText('ไทย 2')
    await card.click()
    await expect(page).toHaveURL(new RegExp(`/vsq-backoffice/collections/slide-pages/${fixtures.slidePageId}`))
  })
})
