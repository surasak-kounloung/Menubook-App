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
    '/admin/login': { cacheControl: 'private' },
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

describe('reports', () => {
  it.each([
    ['a page that fails', { '/en/': { status: 500 } }, '/en/', '500'],
    ['a page that redirects', { '/en/': { status: 308 } }, '/en/', '308'],
    ['a page the browser may keep', { '/promotion/': { cacheControl: 'public, max-age=600' } }, '/promotion/', 'Cache-Control'],
    ['a missing image', { '/media/bg-1234abcd-slide.webp': { status: 404 } }, '/media/bg-1234abcd-slide.webp', '404'],
    ['a probe that should be missing', { '/no-such-page/': {} }, '/no-such-page/', '404'],
    ['a back office that does not answer', { '/admin/login': { status: 500 } }, '/admin/login', '500'],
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
    const { problems } = await check(fakeSite({ '/admin/login': { status: 307, location: '/admin/create-first-user' } }))
    expect(problems).toEqual([{ url: '/admin/login', problem: expect.stringContaining('ตอบ 307 ไปที่ /admin/create-first-user') }])
  })

  it('counts an absolute image URL on the same origin as in the system, and resolves relative ones against the page', async () => {
    const site = fakeSite({
      '/promotion/': { body: '<img src="http://127.0.0.1:3000/media/a-1234abcd-slide.webp"><img src="/media/rel.webp">' },
      '/media/rel.webp': {},
    })
    expect(await check(site)).toEqual({ pages: 3, images: 4, problems: [] })
  })
})

it('needs both --base and --legacy', () => {
  expect(parseCheckSiteArgs(['--base', 'http://127.0.0.1:3000', '--legacy', legacy])).toEqual({ baseUrl: 'http://127.0.0.1:3000', legacyRoot: legacy })
  expect(() => parseCheckSiteArgs(['--base', 'http://127.0.0.1:3000'])).toThrow('--legacy')
})
