import { expect, type Page } from '@playwright/test'

import { APPEND_REVIEW } from '@/lib/reviewOrder'
import type { Media } from '@/payload-types'

import { getTestPayload, resetDb, createUser, createBook, TEST_PASSWORD } from './testPayload'
import { makeImage, uploadImage } from './images'
import { seedPublicSite, type SeededSite } from './publicSite'

export async function seedAdminFixtures(): Promise<{
  adminEmail: string
  editorEmail: string
  password: string
  slidePageId: number | string
  filenames: string[]
  /** The date folder (`YYYY/MM/DD`) each seeded image was stored in, in the order of `filenames`. */
  prefixes: string[]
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
    prefixes: images.map((image) => image.prefix ?? ''),
  }
}

/**
 * Seeds the card-editor fixtures: an admin, book `main` and its slide page `promotion` with `slideCount` Thai slides
 * (images `card-<n>.jpg`; slide 2 is hidden, every other slide shown) and no English or Chinese slides.
 * Slide 2 also has one link on its image, to the page itself.
 */
export async function seedSlideCardFixtures({ slideCount = 3 }: { slideCount?: number } = {}): Promise<{
  adminEmail: string
  password: string
  slidePageId: number | string
  media: Media[]
}> {
  const payload = await getTestPayload()
  await resetDb(payload)

  const admin = await createUser(payload, 'admin', 'admin-cards-e2e@test.local')
  const main = await createBook(payload, 'main', { isRoot: true })

  const media: Media[] = []
  for (let n = 1; n <= slideCount; n++) {
    const data = await makeImage({ width: 800, height: 1000, format: 'jpeg', seed: n })
    media.push(await uploadImage(payload, `card-${n}.jpg`, data, 'image/jpeg'))
  }

  const page = await payload.create({
    collection: 'slide-pages',
    locale: 'th',
    data: { book: main.id, slug: 'promotion', locales: ['th', 'en', 'cn'] },
    overrideAccess: true,
  })
  const selfLink = { type: 'internal' as const, page: { relationTo: 'slide-pages' as const, value: page.id } }
  await payload.update({
    collection: 'slide-pages',
    id: page.id,
    locale: 'th',
    data: {
      slides: media.map((image, index) => ({
        image: image.id,
        visible: index !== 1,
        hotspots: index === 1 ? [{ link: selfLink, x: 10, y: 10, width: 100, height: 100 }] : [],
      })),
    },
    overrideAccess: true,
  })
  await revalidatePublicCache()

  return { adminEmail: admin.email, password: TEST_PASSWORD, slidePageId: page.id, media }
}

/**
 * Seeds the review-order fixtures: an admin; root book `main` with 40 reviews in display order (review n has alt
 * "รีวิว n" and Thai tag "ป้าย n"; review 5 shows in no language) and its Thai review page `reviews`; book `picolaser`
 * with 3 reviews. Every review uses one shared 700 × 700 card image. The ids are returned in display order.
 */
export async function seedReviewOrderFixtures(): Promise<{
  adminEmail: string
  password: string
  mainId: number
  picoId: number
  mainIds: number[]
  picoIds: number[]
}> {
  const payload = await getTestPayload()
  await resetDb(payload)

  const admin = await createUser(payload, 'admin', 'admin-review-order-e2e@test.local')
  const main = await createBook(payload, 'main', { isRoot: true })
  const pico = await createBook(payload, 'picolaser')
  const card = await uploadImage(payload, 'review-card.jpg', await makeImage({ width: 700, height: 700, format: 'jpeg' }), 'image/jpeg')

  const addReviews = async (bookId: number, count: number, hidden: number[] = []): Promise<number[]> => {
    const ids: number[] = []
    for (let n = 1; n <= count; n++) {
      const review = await payload.create({
        collection: 'reviews',
        locale: 'th',
        data: {
          book: bookId,
          cardImage: card.id,
          alt: `รีวิว ${n}`,
          tags: [{ text: `ป้าย ${n}` }],
          ...(hidden.includes(n) ? { showIn: [] } : {}),
        },
        // Seeded in display order: append, do not put each one on top.
        context: { [APPEND_REVIEW]: true },
        overrideAccess: true,
      })
      ids.push(review.id)
    }
    return ids
  }
  const mainIds = await addReviews(main.id, 40, [5])
  const picoIds = await addReviews(pico.id, 3)
  await payload.create({ collection: 'review-pages', data: { book: main.id, slug: 'reviews', locales: ['th'] }, overrideAccess: true })
  await revalidatePublicCache()

  return { adminEmail: admin.email, password: TEST_PASSWORD, mainId: main.id, picoId: pico.id, mainIds, picoIds }
}

/**
 * The slides of one language as stored, read like the back office does: without falling back to Thai.
 * `visible` is read as the public page reads it (only `false` hides a slide); `hotspots` counts the links on the image.
 */
export async function readSlides(
  id: number | string,
  locale: 'th' | 'en' | 'cn',
): Promise<{ image: number | string | null; visible: boolean; hotspots: number }[]> {
  const payload = await getTestPayload()
  const doc = await payload.findByID({ collection: 'slide-pages', id, locale, fallbackLocale: false, depth: 0, overrideAccess: true })
  return (doc.slides ?? []).map((slide) => ({
    image: slide.image == null ? null : typeof slide.image === 'object' ? slide.image.id : slide.image,
    visible: slide.visible !== false,
    hotspots: slide.hotspots?.length ?? 0,
  }))
}

/** Payload's Thai toast after a document is saved (`general:updatedSuccessfully` in @payloadcms/translations th). */
export const SAVE_SUCCESS_TOAST = 'แก้ไขสำเร็จ'

/**
 * Presses Payload's own save button and waits for the success toast of this save. The toasts already shown are marked
 * first, so a toast left from an earlier save in the same test does not count. (Counting them instead would not do:
 * a toast can expire while the save runs.)
 */
export async function saveDocument(page: Page): Promise<void> {
  await page
    .locator('.payload-toast-container .payload-toast-item')
    .evaluateAll((toasts) => toasts.forEach((toast) => toast.setAttribute('data-e2e-earlier', '')))
  await page.locator('#action-save').click()
  await expect(
    page.locator('.payload-toast-container .toast-success:not([data-e2e-earlier])').filter({ hasText: SAVE_SUCCESS_TOAST }),
  ).toHaveCount(1)
}

/** Logs in through the login form; waits for the sidebar nav, which does not depend on the UI language. */
export async function loginAs(page: Page, email: string, password: string): Promise<void> {
  await page.goto('/vsq-backoffice/login')
  await page.fill('#field-email', email)
  await page.fill('#field-password', password)
  await page.click('button[type="submit"]')
  await page.waitForURL(/\/vsq-backoffice\/?$/)
  await expect(page.locator('nav.nav__wrap a[href^="/vsq-backoffice/collections/"]').first()).toBeVisible()
}

/** Seeds the pages used by the routing tests and uploads two images with awkward filenames. */
export async function seedRoutingFixtures(): Promise<{ thaiFilename: string; symbolFilename: string; oddFilenames: string[]; prefix: string }> {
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
  let prefix = ''
  for (const [index, name] of names.entries()) {
    const data = await makeImage({ width: 600, height: 800, format: 'webp', seed: index + 1 })
    const media = await uploadImage(payload, name, data, 'image/webp')
    stored.push(media.filename ?? '')
    prefix = media.prefix ?? ''
  }
  const odd: string[] = []
  for (const [index, name] of ['ลด50%.webp', 'promo..final.webp', '.hidden.webp'].entries()) {
    const data = await makeImage({ width: 600, height: 800, format: 'webp', seed: index + 10 })
    odd.push((await uploadImage(payload, name, data, 'image/webp')).filename ?? '')
  }
  await revalidatePublicCache()
  return { thaiFilename: stored[0], symbolFilename: stored[1], oddFilenames: odd, prefix }
}

/** Empties the test database and writes the public site the public-page browser tests read. */
export async function seedPublicFixtures(): Promise<SeededSite> {
  const payload = await getTestPayload()
  await resetDb(payload)
  const site = await seedPublicSite(payload)
  await revalidatePublicCache()
  return site
}

// 127.0.0.1 reaches the server under test in both configs: `next dev` listens on every address, and the production
// server of playwright.prod.config.ts on 127.0.0.1 only.
const SERVER = 'http://127.0.0.1:3000'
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
