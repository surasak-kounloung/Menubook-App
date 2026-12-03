import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { commentedElements, parseDocument, text } from '@/migration/legacy/dom'
import { detectKind, parseHead, parseNav } from '@/migration/legacy/parseCommon'
import { classifyLegacyPath, findBookDirs, findLegacyPages } from '@/migration/legacy/paths'
import { buildLegacyFixture, read, writeIndex, type LegacyFixture } from '../helpers/legacyFixture'

let tmp: string
let fx: LegacyFixture

describe('legacy site: page discovery and common parts', () => {
  beforeAll(async () => {
    tmp = await mkdtemp(path.join(os.tmpdir(), 'menubook-legacy-'))
    fx = await buildLegacyFixture(tmp)
  })

  afterAll(async () => {
    await rm(tmp, { recursive: true, force: true })
  })

  it('finds every page of the fixture and no others', () => {
    const files = findLegacyPages(fx.root)
    expect(files).toHaveLength(34)
    expect(files).toContain('coolyag/cn/position/armpits/index.html')
    expect(files.every((f) => f.endsWith('index.html') && !f.includes('\\'))).toBe(true)
  })
  it('ignores the app folder, assets and dot folders', async () => {
    for (const dir of ['menubook-app/x', 'assets/x', '.git/x', 'node_modules/x']) await writeIndex(path.join(fx.root, dir))
    expect(findLegacyPages(fx.root)).toHaveLength(34)
  })
  it('recognises the book folders', () => {
    expect(findBookDirs(fx.root, findLegacyPages(fx.root))).toEqual(['coolyag', 'picolaser'])
  })
  it.each([
    ['index.html', null, 'th', [], '/'],
    ['en/index.html', null, 'en', [], '/en/'],
    ['cn/promotion/index.html', null, 'cn', ['promotion'], '/cn/promotion/'],
    ['coolyag/index.html', 'coolyag', 'th', [], '/coolyag/'],
    ['coolyag/cn/position/armpits/index.html', 'coolyag', 'cn', ['position', 'armpits'], '/coolyag/cn/position/armpits/'],
    ['picolaser/en/reviews/index.html', 'picolaser', 'en', ['reviews'], '/picolaser/en/reviews/'],
  ])('classifies %s', (relFile, bookDir, locale, pagePath, urlPath) => {
    expect(classifyLegacyPath(relFile, ['coolyag', 'picolaser'])).toEqual({ relFile, bookDir, locale, pagePath, urlPath })
  })
  it.each([
    ['index.html', 'home', 'main'], ['coolyag/en/index.html', 'home', 'coolyag'], ['picolaser/cn/index.html', 'home', 'picolaser'],
    ['promotion/index.html', 'slides', null], ['coolyag/knowledge/index.html', 'slides', null], ['reviews/index.html', 'reviews', null],
    ['coolyag/position/back/index.html', 'position', null], ['coolyag/evaluation-form/index.html', 'form', null],
  ])('detects the kind of %s', (relFile, kind, layout) => {
    expect(detectKind(read(fx.root, relFile))).toEqual({ kind, layout })
  })
  it('returns null for a page of no known kind', () => {
    expect(detectKind('<html><body><main><p>hello</p></main></body></html>')).toBeNull()
  })
  it('reads the head of the root page', () => {
    expect(parseHead(read(fx.root, 'index.html'))).toEqual({
      title: 'V Square Clinic คลินิกเสริมความงาม', description: 'คำอธิบายเว็บ', canonical: 'https://menubook.example.com/',
      ogImage: 'assets/images/thumbnail_cover.jpg', favicon: 'assets/images/favicon.jpg', logo: 'assets/images/logo-vsq.png',
    })
  })
  it('reads navigation with external links and new-tab targets', () => {
    expect(parseNav(read(fx.root, 'coolyag/index.html'))).toEqual([
      { label: 'หน้าแรก', link: { href: '/coolyag/', newTab: false } },
      { label: 'โปรโมชั่น พิเศษ', link: { href: '/coolyag/promotion/', newTab: false } },
      { label: 'แบบประเมิน', link: { href: 'https://docs.google.com/forms/d/FORM_ID/viewform', newTab: true } },
      { label: 'ความรู้เรื่องเลเซอร์ขน', link: { href: '/coolyag/knowledge/', newTab: false } },
    ])
    expect(parseNav(read(fx.root, 'cn/index.html')).map((n) => n.label)).toEqual(['主页', '促销活动', '前后对比图 Before - After'])
  })
  it('finds commented-out elements and their position among siblings', () => {
    const doc = parseDocument('<div class="l"><div class="i">a</div><!-- <div class="i">b</div> --><div class="i">c</div></div>')
    const found = commentedElements(doc.querySelector('.l')!, '.i')
    expect(found.map((f) => [text(f.element), f.indexAmongSiblings])).toEqual([['b', 1]])
  })
})
