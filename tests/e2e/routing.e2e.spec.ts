import { writeFile } from 'node:fs/promises'
import path from 'node:path'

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
for (const url of ['/%00/', '/coolyag/%00/']) {
  test(`${url} answers 404, not a server error`, async ({ request }) => {
    expect((await get(request, url)).status()).toBe(404)
  })
}
test('a doubled slash never shows a page or a server error', async ({ request }) => {
  const res = await get(request, '/promotion//')
  expect([308, 404]).toContain(res.status())
  if (res.status() === 308) expect(res.headers()['location']).toMatch(/\/promotion\/$/)
})
test('admin and API keep their URLs', async ({ request }) => {
  expect((await get(request, '/vsq-backoffice')).status()).toBeLessThan(400)
  const me = await get(request, '/api/users/me')
  expect(me.status()).toBe(200)
  expect(await me.json()).toHaveProperty('user', null)
})
test('the old address of the back office is a missing page like any other', async ({ request }) => {
  const missing = await get(request, '/nope/')
  for (const url of ['/admin', '/admin/login', '/admin/collections/books']) {
    const res = await get(request, url)
    expect([res.status(), res.headers()['location']], url).toEqual([308, `${url}/`])
    const page = await get(request, `${url}/`)
    expect([page.status(), page.headers()['cache-control']], url).toEqual([404, missing.headers()['cache-control']])
    expect(await page.text()).not.toContain('vsq-backoffice')
  }
})
test('a public page and its scripts do not name the back office', async ({ request, baseURL }) => {
  const html = await (await get(request, '/promotion/')).text()
  const scripts = [...html.matchAll(/src="(\/_next\/[^"]+\.js[^"]*)"/g)].map((match) => match[1])
  expect(scripts.length).toBeGreaterThan(0)
  expect(html).not.toContain('vsq-backoffice')
  for (const src of scripts) {
    const res = await request.get(new URL(src, baseURL).href)
    expect(res.status(), src).toBe(200)
    expect((await res.text()).includes('vsq-backoffice'), src).toBe(false)
  }
})
const IMMUTABLE = 'public, max-age=31536000, immutable'
test('uploaded images are served from their date folder under /media/, including odd filenames', async ({ request }) => {
  expect(files.prefix).toMatch(/^\d{4}\/\d{2}\/\d{2}$/)
  const thumb = files.thaiFilename.replace(/\.webp$/, '-thumb.webp')
  for (const name of [files.thaiFilename, files.symbolFilename, thumb, ...files.oddFilenames]) {
    const res = await get(request, `/media/${files.prefix}/${encodeURIComponent(name)}`)
    expect(res.status()).toBe(200)
    expect(res.headers()['content-type']).toContain('image/webp')
    expect(res.headers()['cache-control']).toBe(IMMUTABLE)
  }
})
test('the media URL cannot reach files outside the media folder', async ({ request }) => {
  const folder = files.prefix
  for (const url of ['/media/..%2F.env', '/media/%2e%2e/%2e%2e/package.json', '/media/missing.webp', `/media/${folder}/..%2F.env`, `/media/${folder}/%2e%2e/x.webp`, '/media/2026/13/45/x.webp']) {
    const res = await get(request, url)
    expect([400, 404]).toContain(res.status())
  }
})
test('media documents are staff-only in the API while /media/ still serves the files', async ({ request }) => {
  expect([401, 403]).toContain((await get(request, '/api/media')).status())
  expect((await get(request, `/media/${files.prefix}/${encodeURIComponent(files.thaiFilename)}`)).status()).toBe(200)
})
test('a missing image answers exactly 404', async ({ request }) => {
  expect((await get(request, '/media/missing.webp')).status()).toBe(404)
})
test('a file with a disallowed extension is not served', async ({ request }) => {
  await writeFile(path.join(path.resolve(process.env.MEDIA_DIR ?? 'media'), 'note.txt'), 'secret')
  expect((await get(request, '/media/note.txt')).status()).toBe(404)
})
test('a media URL with two segments answers 404', async ({ request }) => {
  expect((await get(request, '/media/a/b.webp')).status()).toBe(404)
})
