import { test, expect } from '@playwright/test'

import { loginAs, seedAdminFixtures } from '../helpers/e2e'

test.describe('Back office shell', () => {
  let fixtures: Awaited<ReturnType<typeof seedAdminFixtures>>

  test.beforeAll(async () => {
    fixtures = await seedAdminFixtures()
  })

  test('login page shows the logo on dark blue', async ({ page }) => {
    await page.goto('/admin/login')
    const logo = page.locator('img[src="/assets/admin/logo-vsq.png"]').first()
    await expect(logo).toBeVisible()
    expect((await logo.boundingBox())!.width).toBeLessThanOrEqual(136)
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
    await page.goto('/admin/login')
    const logo = page.locator('img[src="/assets/admin/logo-vsq.png"]').first()
    await expect(logo).toBeVisible()
    expect(await nearestBackdrop(logo)).toBe('rgb(31, 63, 107)')

    await page.goto('/admin/users/verify/x')
    const verifyLogo = page.locator('.template-minimal img[src="/assets/admin/logo-vsq.png"]').first()
    await expect(verifyLogo).toBeVisible()
    expect(await nearestBackdrop(verifyLogo)).toBe('rgb(31, 63, 107)')
  })

  test('other minimal-template pages keep a white card with dark text', async ({ page }) => {
    await page.goto('/admin/forgot')
    const heading = page.locator('.template-minimal h1').first()
    await expect(heading).toBeVisible()
    const wrap = page.locator('.template-minimal__wrap')
    expect(await wrap.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(255, 255, 255)')
    const [r, g, b] = (await heading.evaluate((el) => getComputedStyle(el).color)).match(/\d+/g)!.map(Number)
    expect((r + g + b) / 3).toBeLessThan(100)
  })

  test('admin uses Kanit, the light theme and the nav brand', async ({ page }) => {
    await loginAs(page, fixtures.adminEmail, fixtures.password)
    expect(await page.evaluate(() => getComputedStyle(document.body).fontFamily)).toContain('Kanit')
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
    await expect(page.locator('nav.nav__wrap').getByRole('link', { name: /Menubook/ })).toHaveAttribute('href', '/admin')
    const navBg = await page.locator('.nav').evaluate((el) => getComputedStyle(el).backgroundColor)
    expect(navBg).toBe('rgb(31, 63, 107)')
  })
})
