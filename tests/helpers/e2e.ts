import { expect, type Page } from '@playwright/test'

import { getTestPayload, resetDb, createUser, createBook, TEST_PASSWORD } from './testPayload'
import { makeImage, uploadImage } from './images'

export async function seedAdminFixtures(): Promise<{
  adminEmail: string
  editorEmail: string
  password: string
  slidePageId: number | string
  filenames: string[]
}> {
  const payload = await getTestPayload()
  await resetDb(payload)

  const admin = await createUser(payload, 'admin', 'admin-e2e@test.local')
  const editor = await createUser(payload, 'editor', 'editor-e2e@test.local')
  const main = await createBook(payload, 'main', { isRoot: true })

  const images = []
  for (const seed of [1, 2]) {
    const data = await makeImage({ width: 1200, height: 1600, format: 'jpeg', seed })
    images.push(await uploadImage(payload, `slide-${seed}.jpg`, data, 'image/jpeg'))
  }

  const page = await payload.create({
    collection: 'slide-pages',
    locale: 'th',
    data: {
      book: main.id,
      slug: 'promotion',
      locales: ['th', 'en', 'cn'],
      slides: [
        { image: images[0].id, visible: true },
        { image: images[1].id, visible: false },
      ],
    },
    overrideAccess: true,
  })

  return {
    adminEmail: admin.email,
    editorEmail: editor.email,
    password: TEST_PASSWORD,
    slidePageId: page.id,
    filenames: images.map((image) => image.filename ?? ''),
  }
}

/** Logs in through the login form; waits for the sidebar nav, which does not depend on the UI language. */
export async function loginAs(page: Page, email: string, password: string): Promise<void> {
  await page.goto('/admin/login')
  await page.fill('#field-email', email)
  await page.fill('#field-password', password)
  await page.click('button[type="submit"]')
  await page.waitForURL(/\/admin\/?$/)
  await expect(page.locator('nav.nav__wrap a[href^="/admin/collections/"]').first()).toBeVisible()
}
