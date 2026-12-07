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
