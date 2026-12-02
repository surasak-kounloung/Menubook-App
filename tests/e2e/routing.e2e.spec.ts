import { test, expect, type APIRequestContext } from '@playwright/test'

import { seedRoutingFixtures } from '../helpers/e2e'

let files: Awaited<ReturnType<typeof seedRoutingFixtures>>

test.beforeAll(async () => {
  files = await seedRoutingFixtures()
})

const get = (request: APIRequestContext, url: string) => request.get(url, { maxRedirects: 0 })
const ok: Array<[string, string, string, string]> = [
  ['/', 'home', 'main', 'th'],
  ['/en/', 'home', 'main', 'en'],
  ['/cn/promotion/', 'slides', 'main', 'cn'],
  ['/reviews/', 'reviews', 'main', 'th'],
  ['/coolyag/', 'home', 'coolyag', 'th'],
  ['/coolyag/cn/position/armpits/', 'position', 'coolyag', 'cn'],
  ['/coolyag/evaluation-form/', 'form', 'coolyag', 'th'],
]
for (const [url, type, book, locale] of ok) {
  test(`${url} answers 200 without a redirect`, async ({ request }) => {
    const res = await get(request, url)
    expect(res.status()).toBe(200)
    const html = await res.text()
    expect(html).toContain(`data-page-type="${type}"`)
    expect(html).toContain(`data-book="${book}"`)
    expect(html).toContain(`data-locale="${locale}"`)
  })
}
test('a public URL without a trailing slash redirects to the slash form', async ({ request }) => {
  const res = await get(request, '/promotion?x=1')
  expect(res.status()).toBe(308)
  expect(res.headers()['location']).toMatch(/\/promotion\/\?x=1$/)
})
for (const url of ['/nope/', '/coolyag/en/evaluation-form/', '/EN/', '/promotion/extra/']) {
  test(`${url} answers 404`, async ({ request }) => {
    expect((await get(request, url)).status()).toBe(404)
  })
}
test('a doubled slash never shows a page or a server error', async ({ request }) => {
  const res = await get(request, '/promotion//')
  expect([308, 404]).toContain(res.status())
  if (res.status() === 308) expect(res.headers()['location']).toMatch(/\/promotion\/$/)
})
test('admin and API keep their URLs', async ({ request }) => {
  expect((await get(request, '/admin')).status()).toBeLessThan(400)
  const me = await get(request, '/api/users/me')
  expect(me.status()).toBe(200)
  expect(await me.json()).toHaveProperty('user', null)
})
test('uploaded images are served under /media/ including odd filenames', async ({ request }) => {
  for (const name of [files.thaiFilename, files.symbolFilename]) {
    const res = await get(request, '/media/' + encodeURIComponent(name))
    expect(res.status()).toBe(200)
    expect(res.headers()['content-type']).toContain('image/webp')
  }
})
test('the media URL cannot reach files outside the media folder', async ({ request }) => {
  // Payload answers 403 for a literal "../" and 404 when the decoded path has no such media document.
  for (const url of ['/media/..%2F.env', '/media/%2e%2e/%2e%2e/package.json']) {
    const res = await get(request, url)
    expect([400, 403, 404]).toContain(res.status())
  }
  // Payload answers 500 (not 404) for a public file name that is not on disk; it must never be a 200.
  const missing = await get(request, '/media/missing.webp')
  expect(missing.status()).toBeGreaterThanOrEqual(400)
})
