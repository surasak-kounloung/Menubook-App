import { test, expect } from '@playwright/test'

import { loginAs, seedAdminFixtures } from '../helpers/e2e'

test.describe('Back office presentation', () => {
  let fixtures: Awaited<ReturnType<typeof seedAdminFixtures>>

  test.beforeAll(async () => {
    fixtures = await seedAdminFixtures()
  })

  test('admin sees the Thai menu in the specified order', async ({ page }) => {
    await loginAs(page, fixtures.adminEmail, fixtures.password)
    const nav = page.locator('nav.nav__wrap')
    await expect(nav).toContainText('เนื้อหา')
    // Payload lists a group's collections before its globals, so users come before site settings.
    const labels = ['สมุดเมนู', 'หน้าสไลด์', 'หน้ารีวิว', 'รีวิว', 'หมวดรีวิว', 'หน้าตำแหน่ง', 'หน้าแบบฟอร์ม', 'รูปภาพ', 'ผู้ใช้', 'ตั้งค่าเว็บไซต์']
    const text = await nav.innerText()
    const positions = labels.map((l) => text.indexOf(l))
    expect(positions.every((p) => p >= 0)).toBe(true)
    expect([...positions].sort((a, b) => a - b)).toEqual(positions)
  })

  test('editor does not see users or site settings', async ({ page }) => {
    await loginAs(page, fixtures.editorEmail, fixtures.password)
    const nav = page.locator('nav.nav__wrap')
    await expect(nav).toContainText('สมุดเมนู')
    await expect(nav).not.toContainText('ผู้ใช้')
    await expect(nav).not.toContainText('ตั้งค่าเว็บไซต์')
  })

  test('slide rows show a thumbnail, the filename and the hidden state', async ({ page }) => {
    await loginAs(page, fixtures.adminEmail, fixtures.password)
    await page.goto(`/admin/collections/slide-pages/${fixtures.slidePageId}`)
    // The row label is a <span>; the upload field inside the collapsed row repeats the name in a link.
    for (const name of fixtures.filenames) await expect(page.locator('span').getByText(name, { exact: true })).toBeVisible()
    await expect(page.locator('img[src*="/api/media/file/"], img[src*="/media/"]').first()).toBeVisible()
    await expect(page.getByText('ซ่อน')).toHaveCount(1)
  })
})
