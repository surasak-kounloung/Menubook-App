import { expect, type Page } from '@playwright/test'

import { getTestPayload, resetDb, createUser, createBook, TEST_PASSWORD } from './testPayload'
import { makeImage, uploadImage } from './images'
import { seedPublicSite, type SeededSite } from './publicSite'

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
  await revalidatePublicCache()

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

/** Seeds the pages used by the routing tests and uploads two images with awkward filenames. */
export async function seedRoutingFixtures(): Promise<{ thaiFilename: string; symbolFilename: string; oddFilenames: string[] }> {
  const payload = await getTestPayload()
  await resetDb(payload)

  const all: ('th' | 'en' | 'cn')[] = ['th', 'en', 'cn']
  const main = await createBook(payload, 'main', { isRoot: true })
  const cool = await createBook(payload, 'coolyag')
  await payload.create({ collection: 'slide-pages', data: { book: main.id, slug: 'promotion', locales: all } })
  await payload.create({ collection: 'review-pages', data: { book: main.id, slug: 'reviews', locales: all } })
  await payload.create({ collection: 'position-pages', data: { book: cool.id, slug: 'armpits', locales: all } })
  await payload.create({
    collection: 'form-pages',
    data: { book: cool.id, slug: 'evaluation-form', locales: ['th'], formActionUrl: 'https://example.com/form' },
  })

  const names = ['02_หัตถการยอดฮิต-TH-030426.webp', 'Pro-Fill&Firm [Th] card.webp']
  const stored: string[] = []
  for (const [index, name] of names.entries()) {
    const data = await makeImage({ width: 600, height: 800, format: 'webp', seed: index + 1 })
    const media = await uploadImage(payload, name, data, 'image/webp')
    stored.push(media.filename ?? '')
  }
  const odd: string[] = []
  for (const [index, name] of ['ลด50%.webp', 'promo..final.webp', '.hidden.webp'].entries()) {
    const data = await makeImage({ width: 600, height: 800, format: 'webp', seed: index + 10 })
    odd.push((await uploadImage(payload, name, data, 'image/webp')).filename ?? '')
  }
  await revalidatePublicCache()
  return { thaiFilename: stored[0], symbolFilename: stored[1], oddFilenames: odd }
}

/** Empties the test database and writes the public site the public-page browser tests read. */
export async function seedPublicFixtures(): Promise<SeededSite> {
  const payload = await getTestPayload()
  await resetDb(payload)
  const site = await seedPublicSite(payload)
  await revalidatePublicCache()
  return site
}

const SERVER = 'http://localhost:3000'
const CACHE_ADMIN_EMAIL = 'cache-e2e@test.local'

/**
 * Clears the public-page cache of the server under test. The seed functions write the database from the test process,
 * where the back office's own cache clearing cannot reach the server, so they call this when they are done.
 */
export async function revalidatePublicCache(): Promise<void> {
  const payload = await getTestPayload()
  const { totalDocs } = await payload.count({ collection: 'users', where: { email: { equals: CACHE_ADMIN_EMAIL } }, overrideAccess: true })
  if (totalDocs === 0) await createUser(payload, 'admin', CACHE_ADMIN_EMAIL)

  const login = await fetch(`${SERVER}/api/users/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: CACHE_ADMIN_EMAIL, password: TEST_PASSWORD }),
  })
  if (login.status !== 200) throw new Error(`revalidatePublicCache: login answered ${login.status}: ${await login.text()}`)
  const { token } = (await login.json()) as { token: string }

  const res = await fetch(`${SERVER}/api/public-cache/revalidate`, { method: 'POST', headers: { Authorization: `JWT ${token}` } })
  if (res.status !== 200) throw new Error(`revalidatePublicCache: /api/public-cache/revalidate answered ${res.status}: ${await res.text()}`)
}

/**
 * Wait until React has hydrated the element matching `selector` (its event handlers are live).
 * On `next dev` a click sent right after `page.goto` can land before hydration and be lost.
 */
export async function waitForHydration(page: Page, selector: string): Promise<void> {
  await page.waitForFunction((sel) => {
    const el = document.querySelector(sel)
    return el !== null && Object.keys(el).some((key) => key.startsWith('__reactProps$'))
  }, selector)
}
