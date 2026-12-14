// Runs only with playwright.prod.config.ts (next build && next start): `next dev` renders every request and keeps no cache.
import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

import { createUser, getTestPayload, TEST_PASSWORD } from '../helpers/testPayload'
import { loginAs, seedPublicFixtures, waitForHydration } from '../helpers/e2e'
import type { SeededSite } from '../helpers/publicSite'

let site: SeededSite
let adminEmail = ''
let editorEmail = ''
test.beforeAll(async ({}, testInfo) => {
  testInfo.setTimeout(180_000)
  site = await seedPublicFixtures()
  const payload = await getTestPayload()
  adminEmail = (await createUser(payload, 'admin', 'admin-cache@test.local')).email
  editorEmail = (await createUser(payload, 'editor', 'editor-cache@test.local')).email
})

const token = async (request: APIRequestContext, email: string) => {
  const res = await request.post('/api/users/login', { data: { email, password: TEST_PASSWORD } })
  expect(res.ok()).toBe(true)
  return ((await res.json()) as { token: string }).token
}
const slideSources = (page: Page) => page.locator('.promotion-item img').evaluateAll((imgs) => imgs.map((img) => img.getAttribute('src')))
async function expectWithin10s(page: Page, url: string, check: (page: Page) => Promise<boolean>) {
  const deadline = Date.now() + 10_000
  for (;;) {
    await page.goto(url)
    if (await check(page)) return
    if (Date.now() > deadline) throw new Error(`${url} did not change within 10 seconds`)
    await page.waitForTimeout(500)
  }
}

test('public pages come from the cache and tell browsers and Cloudflare not to keep them', async ({ request }) => {
  await request.get('/promotion/')
  const res = await request.get('/promotion/')
  expect(res.headers()['x-nextjs-cache']).toBe('HIT')
  expect(res.headers()['cache-control']).toBe('no-cache')
  expect((await request.get('/')).headers()['cache-control']).toBe('no-cache')
})

test('adding, hiding, reordering and deleting slides through the API shows within 10 seconds', async ({ page, request }) => {
  const auth = { Authorization: `JWT ${await token(request, adminEmail)}` }
  const patch = async (slides: unknown[]) => {
    const res = await request.patch(`/api/slide-pages/${site.pages.coolPromotion}?locale=th`, { headers: auth, data: { slides } })
    expect(res.ok()).toBe(true)
  }
  const s1 = site.media['slide-1.webp'].id
  const s2 = site.media['slide-2.webp'].id
  const s5 = site.media['slide-5.webp'].id
  const has = (n: number) => async (p: Page) => (await slideSources(p)).length === n
  await page.goto('/coolyag/promotion/')
  await patch([{ image: s1, visible: true }, { image: s2, visible: true }, { image: s5, visible: true }])
  await expectWithin10s(page, '/coolyag/promotion/', has(3))
  await patch([{ image: s1, visible: true }, { image: s2, visible: false }, { image: s5, visible: true }])
  await expectWithin10s(page, '/coolyag/promotion/', has(2))
  await patch([{ image: s5, visible: true }, { image: s1, visible: true }])
  await expectWithin10s(page, '/coolyag/promotion/', async (p) => ((await slideSources(p))[0] ?? '').includes('slide-5'))
  await patch([{ image: s1, visible: true }])
  await expectWithin10s(page, '/coolyag/promotion/', has(1))
})

test('hiding a slide in the back office shows on the public page within 10 seconds', async ({ page }) => {
  await page.goto('/promotion/')
  const before = (await slideSources(page)).length
  await loginAs(page, adminEmail, TEST_PASSWORD)
  await page.goto(`/vsq-backoffice/collections/slide-pages/${site.pages.promotion}`)
  await waitForHydration(page, '.slide-cards')
  // The slides open as cards: switch the first one off, save.
  const first = page.getByRole('switch', { name: 'แสดงสไลด์ 1', exact: true })
  await first.click()
  await expect(first).toHaveAttribute('aria-checked', 'false')
  await page.click('#action-save')
  await expect(page.locator('.payload-toast-container')).toContainText(/./)
  await expectWithin10s(page, '/promotion/', async (p) => (await slideSources(p)).length === before - 1)
})

test('a page created after a 404 was cached opens within 10 seconds', async ({ page, request }) => {
  expect((await request.get('/coolyag/newpage/')).status()).toBe(404)
  const auth = { Authorization: `JWT ${await token(request, adminEmail)}` }
  const res = await request.post('/api/slide-pages?locale=th', { headers: auth, data: { book: site.books.coolyag.id, slug: 'newpage', locales: ['th', 'en', 'cn'] } })
  expect(res.ok()).toBe(true)
  await expectWithin10s(page, '/coolyag/newpage/', async (p) => (await p.locator('body').getAttribute('data-page-type')) === 'slides')
})

test('only an admin may clear the public cache', async ({ request }) => {
  expect((await request.post('/api/public-cache/revalidate')).status()).toBe(403)
  const editor = await request.post('/api/public-cache/revalidate', { headers: { Authorization: `JWT ${await token(request, editorEmail)}` } })
  expect(editor.status()).toBe(403)
  const admin = await request.post('/api/public-cache/revalidate', { headers: { Authorization: `JWT ${await token(request, adminEmail)}` } })
  expect(admin.status()).toBe(200)
  expect(await admin.json()).toEqual({ revalidated: true })
})
