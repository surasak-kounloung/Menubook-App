import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { checkSite, legacyUrlPaths, parseCheckSiteArgs } from '@/cli/checkSite'

let legacy: string
beforeAll(async () => {
  legacy = await mkdtemp(path.join(os.tmpdir(), 'menubook-site-'))
  for (const dir of ['', 'en', 'promotion', 'menubook-app']) {
    await mkdir(path.join(legacy, dir), { recursive: true })
    await writeFile(path.join(legacy, dir, 'index.html'), '<html></html>')
  }
})
afterAll(() => rm(legacy, { recursive: true, force: true }))

type Answer = { status?: number; body?: string; cacheControl?: string; location?: string }
const HOME = '<img src="/media/a-1234abcd-slide.webp"><div style="background-image: url(&quot;/media/bg-1234abcd-slide.webp&quot;)"></div><img src="/assets/images/icon-close.png">'

function fakeSite(over: Record<string, Answer> = {}): { fetch: typeof fetch; requested: string[] } {
  const answers: Record<string, Answer> = {
    '/': { body: HOME },
    '/en/': { body: '<img src="/media/a-1234abcd-slide.webp">' },
    '/promotion/': {},
    '/vsq-backoffice/login': { cacheControl: 'private' },
    '/media/a-1234abcd-slide.webp': {},
    '/media/bg-1234abcd-slide.webp': {},
    '/assets/images/icon-close.png': {},
    ...over,
  }
  const requested: string[] = []
  const fetchStub = async (input: RequestInfo | URL): Promise<Response> => {
    const url = new URL(String(input))
    requested.push(url.href)
    const answer = answers[url.pathname]
    if (!answer) return new Response('Not Found', { status: 404 })
    const headers: Record<string, string> = { 'cache-control': answer.cacheControl ?? 'no-cache' }
    if (answer.location) headers.location = answer.location
    return new Response(answer.body ?? '<html></html>', { status: answer.status ?? 200, headers })
  }
  return { fetch: fetchStub as typeof fetch, requested }
}

const check = (site: ReturnType<typeof fakeSite>) => checkSite({ baseUrl: 'http://127.0.0.1:3000', legacyRoot: legacy, fetch: site.fetch })

it('lists the public URL of every legacy page with its trailing slash, without the app folder', () => {
  expect(legacyUrlPaths(legacy).sort()).toEqual(['/', '/en/', '/promotion/'])
})

it('passes a site whose pages and images all answer, and fetches each image once', async () => {
  const site = fakeSite()
  expect(await check(site)).toEqual({ pages: 3, images: 3, problems: [] })
  expect(site.requested.filter((u) => u.endsWith('/media/a-1234abcd-slide.webp'))).toHaveLength(1)
})

it('requests an image under a date folder by its whole path', async () => {
  const site = fakeSite({
    '/promotion/': { body: '<img src="/media/2026/12/09/a-1234abcd-slide.webp">' },
    '/media/2026/12/09/a-1234abcd-slide.webp': {},
  })
  expect((await check(site)).problems).toEqual([])
  expect(site.requested.filter((u) => u.endsWith('/media/2026/12/09/a-1234abcd-slide.webp'))).toHaveLength(1)
})

describe('images written only in the page text', () => {
  const flight = (json: string): string => `<script>self.__next_f.push([1,${JSON.stringify(json)}])</script>`

  it('opens a /media/ path and reports an outside image URL found in a flight-payload string', async () => {
    const payload = flight('{"slides":[{"image":{"url":"/media/deep-1234abcd-slide.webp"},"thumb":{"url":"https://cdn.example.com/p/t.JPG?w=1&h=2"}}]}')
    expect(payload).toContain('\\"url\\":\\"/media/deep')
    const site = fakeSite({ '/promotion/': { body: payload }, '/media/deep-1234abcd-slide.webp': {} })
    const { problems, images } = await check(site)
    expect(site.requested).toContain('http://127.0.0.1:3000/media/deep-1234abcd-slide.webp')
    expect(images).toBe(4)
    expect(problems).toEqual([{ url: '/promotion/', problem: 'รูปจากนอกระบบ: https://cdn.example.com/p/t.JPG?w=1&h=2' }])
    expect(site.requested.some((u) => u.includes('cdn.example.com'))).toBe(false)
  })

  it('joins a /media/ path that Next split across two flight chunks before looking for it', async () => {
    const body =
      '<script>self.__next_f.push([1,"a:[\\"$\\",{\\"url\\":\\"/media/2026/12/09/logo-vsq-ba4"])</script>' +
      '<script>self.__next_f.push([1,"67778-slide.webp\\",\\"alt\\":\\"x\\"}]"])</script>'
    const whole = '/media/2026/12/09/logo-vsq-ba467778-slide.webp'
    const site = fakeSite({ '/promotion/': { body }, [whole]: {} })
    const { problems } = await check(site)
    expect(problems).toEqual([])
    expect(site.requested).toContain('http://127.0.0.1:3000' + whole)
    expect(site.requested.some((u) => u.endsWith('logo-vsq-ba4'))).toBe(false)
  })

  it('reports a missing image that only the flight payload names', async () => {
    const site = fakeSite({ '/promotion/': { body: flight('{"url":"/media/gone-1234abcd.webp"}') } })
    const { problems } = await check(site)
    expect(problems).toEqual([{ url: '/media/gone-1234abcd.webp', problem: expect.stringContaining('404') }])
  })

  it('opens the app media named by an og:image with the public domain on the checked app, not as an outside image', async () => {
    const body = '<meta property="og:image" content="https://menubook.example.com/media/a-1234abcd-slide.webp"/>'
    const site = fakeSite({ '/promotion/': { body } })
    expect(await check(site)).toEqual({ pages: 3, images: 3, problems: [] })
    expect(site.requested.some((u) => u.includes('menubook.example.com'))).toBe(false)
  })

  it('keeps parentheses that belong to a file name, and stops at the one that closes a url(...)', async () => {
    const body = flight('{"url":"/media/name-(1)-x.webp"}') + '<i data-x="url(/media/css-1234abcd.webp)"></i>'
    const site = fakeSite({ '/promotion/': { body }, '/media/name-(1)-x.webp': {}, '/media/css-1234abcd.webp': {} })
    expect(await check(site)).toEqual({ pages: 3, images: 5, problems: [] })
  })

  it('does not take /_next/static/media/ font files, or a non-image absolute URL, for images', async () => {
    const body = '<link rel="preload" href="/_next/static/media/font.woff2"><a href="https://example.com/page">x</a>' + flight('"/_next/static/media/font2.woff2"')
    const site = fakeSite({ '/promotion/': { body } })
    expect(await check(site)).toEqual({ pages: 3, images: 3, problems: [] })
    expect(site.requested.some((u) => u.includes('font'))).toBe(false)
  })
})

describe('reports', () => {
  it.each([
    ['a page that fails', { '/en/': { status: 500 } }, '/en/', '500'],
    ['a page that redirects', { '/en/': { status: 308 } }, '/en/', '308'],
    ['a page the browser may keep', { '/promotion/': { cacheControl: 'public, max-age=600' } }, '/promotion/', 'Cache-Control'],
    ['a missing image', { '/media/bg-1234abcd-slide.webp': { status: 404 } }, '/media/bg-1234abcd-slide.webp', '404'],
    ['a probe that should be missing', { '/no-such-page/': {} }, '/no-such-page/', '404'],
    ['a back office that does not answer', { '/vsq-backoffice/login': { status: 500 } }, '/vsq-backoffice/login', '500'],
  ])('%s', async (_name, over, url, words) => {
    const { problems } = await check(fakeSite(over))
    expect(problems).toHaveLength(1)
    expect(problems[0].url).toBe(url)
    expect(problems[0].problem).toContain(words)
  })

  it('an image from another site, without requesting it', async () => {
    const site = fakeSite({ '/promotion/': { body: '<img src="https://www.example.com/wp-content/uploads/x.jpg">' } })
    const { problems } = await check(site)
    expect(problems).toEqual([{ url: '/promotion/', problem: expect.stringContaining('รูปจากนอกระบบ') }])
    expect(site.requested.some((u) => u.includes('example.com'))).toBe(false)
  })

  it('names where a redirect goes', async () => {
    const { problems } = await check(fakeSite({ '/vsq-backoffice/login': { status: 307, location: '/vsq-backoffice/create-first-user' } }))
    expect(problems).toEqual([{ url: '/vsq-backoffice/login', problem: expect.stringContaining('ตอบ 307 ไปที่ /vsq-backoffice/create-first-user') }])
  })

  it('counts an absolute image URL on the same origin as in the system, and resolves relative ones against the page', async () => {
    const site = fakeSite({
      '/promotion/': { body: '<img src="http://127.0.0.1:3000/media/a-1234abcd-slide.webp"><img src="/media/rel.webp">' },
      '/media/rel.webp': {},
    })
    expect(await check(site)).toEqual({ pages: 3, images: 4, problems: [] })
  })
})

it('reports a legacy folder with no page as a problem, not a pass', async () => {
  const empty = await mkdtemp(path.join(os.tmpdir(), 'menubook-empty-'))
  try {
    const { pages, problems } = await checkSite({ baseUrl: 'http://127.0.0.1:3000', legacyRoot: empty, fetch: fakeSite().fetch })
    expect(pages).toBe(0)
    expect(problems).toEqual([{ url: empty, problem: expect.stringContaining('ไม่พบหน้าเว็บ') }])
  } finally {
    await rm(empty, { recursive: true, force: true })
  }
})

it('refuses a --base that is not a URL and a --legacy folder that does not exist, naming the flag in Thai', () => {
  expect(() => parseCheckSiteArgs(['--base', '127.0.0.1:3000x', '--legacy', legacy])).toThrow(/--base.*ที่อยู่เต็ม/)
  expect(() => parseCheckSiteArgs(['--base', 'not a url', '--legacy', legacy])).toThrow('--base')
  expect(() => parseCheckSiteArgs(['--base', 'http://127.0.0.1:3000', '--legacy', path.join(legacy, 'nope')])).toThrow(/ไม่พบโฟลเดอร์.*--legacy/)
})

it('needs both --base and --legacy', () => {
  expect(parseCheckSiteArgs(['--base', 'http://127.0.0.1:3000', '--legacy', legacy])).toEqual({ baseUrl: 'http://127.0.0.1:3000', legacyRoot: legacy })
  expect(() => parseCheckSiteArgs(['--base', 'http://127.0.0.1:3000'])).toThrow('--legacy')
})
