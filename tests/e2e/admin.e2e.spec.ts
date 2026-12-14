import { test, expect, type Page } from '@playwright/test'

import { loginAs, seedAdminFixtures } from '../helpers/e2e'

test.describe('Back office presentation', () => {
  let fixtures: Awaited<ReturnType<typeof seedAdminFixtures>>

  test.beforeAll(async () => {
    fixtures = await seedAdminFixtures()
  })

  // Whole menu items, selected by href (collection or global links), never by substring of the sidebar text.
  const menuItems = (page: Page) =>
    page.locator('nav.nav__wrap a[href^="/vsq-backoffice/collections/"], nav.nav__wrap a[href^="/vsq-backoffice/globals/"]').allInnerTexts()
  const groupHeadings = (page: Page) => page.locator('nav.nav__wrap button').allInnerTexts()
  const trimmed = (items: string[]) => items.map((item) => item.trim())

  // Payload lists a group's collections before its globals, so users come before site settings.
  const adminMenu = ['สมุดเมนู', 'หน้าสไลด์', 'หน้ารีวิว', 'รีวิว', 'หมวดรีวิว', 'หน้าตำแหน่ง', 'หน้าแบบฟอร์ม', 'รูปภาพ', 'ผู้ใช้', 'ตั้งค่าเว็บไซต์']

  test('admin sees the Thai menu in the specified order', async ({ page }) => {
    await loginAs(page, fixtures.adminEmail, fixtures.password)
    await expect(page.locator('nav.nav__wrap')).toContainText('เนื้อหา')
    expect(trimmed(await groupHeadings(page))).toEqual(['เนื้อหา', 'คลังรูป', 'ระบบ'])
    expect(trimmed(await menuItems(page))).toEqual(adminMenu)
  })

  test('editor does not see users or site settings', async ({ page }) => {
    await loginAs(page, fixtures.editorEmail, fixtures.password)
    await expect(page.locator('nav.nav__wrap')).toContainText('สมุดเมนู')
    expect(trimmed(await menuItems(page))).toEqual(adminMenu.filter((item) => item !== 'ผู้ใช้' && item !== 'ตั้งค่าเว็บไซต์'))
  })

  test('slide rows show a thumbnail, the filename and the hidden state', async ({ page }) => {
    await loginAs(page, fixtures.adminEmail, fixtures.password)
    await page.goto(`/vsq-backoffice/collections/slide-pages/${fixtures.slidePageId}`)
    // The slides open as cards, in slide order; the full filename is in the title of the shortened name.
    await expect(page.locator('.slide-card')).toHaveCount(2)
    for (const [index, name] of fixtures.filenames.entries()) {
      await expect(page.locator('.slide-card').nth(index).locator('.slide-card__filename[title]')).toHaveAttribute('title', name)
    }
    for (const [index, prefix] of fixtures.prefixes.entries()) {
      await expect(page.locator('.slide-card').nth(index).locator('img.slide-card__image')).toHaveAttribute('src', new RegExp(`^/media/${prefix}/`))
    }
    await expect(page.locator('img.slide-card__image[src^="/media/"]')).toHaveCount(2)
    await expect(page.locator('img.slide-card__image[src^="/media/"]').first()).toBeVisible()
    await expect(page.locator('.slide-card__hidden')).toHaveCount(1)
  })

  test('yes/no columns read enable or disable, not จริง or เท็จ', async ({ page }) => {
    await loginAs(page, fixtures.adminEmail, fixtures.password)
    await page.goto('/vsq-backoffice/collections/books')
    // The only seeded book is the root book, so its "is root" cell reads enable.
    await expect(page.locator('.bool-cell')).toHaveText(['enable'])
    await expect(page.locator('.table')).not.toContainText(/จริง|เท็จ/)
  })

  test('staff open a dated image through /api/media/file, the public cannot', async ({ page, request }) => {
    const url = `/api/media/file/${encodeURIComponent(fixtures.filenames[0])}`
    await loginAs(page, fixtures.editorEmail, fixtures.password)
    // As an <img> in the back office sends it: Payload takes the login cookie of a same-origin request only.
    const staff = await page.request.get(url, { headers: { 'Sec-Fetch-Site': 'same-origin' } })
    expect(staff.status()).toBe(200)
    expect(staff.headers()['content-type']).toMatch(/^image\//)
    expect((await request.get(url, { maxRedirects: 0 })).status()).not.toBe(200)
  })
})
