import fs from 'node:fs'
import { copyFile, mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { canonicalRef, resolveAsset } from '@/migration/assets'
import { readLegacySite } from '@/migration/legacy/site'
import { buildLegacyFixture, hideLastReviewItem, read, removeLastReviewItem, replaceInFile, writeIndex, type LegacyFixture } from '../helpers/legacyFixture'

let tmp: string
let fx: LegacyFixture

describe('legacy site: reading the whole site', () => {
  beforeEach(async () => {
    tmp = await mkdtemp(path.join(os.tmpdir(), 'menubook-legacy-'))
    fx = await buildLegacyFixture(tmp)
  })

  afterEach(async () => {
    await rm(tmp, { recursive: true, force: true })
  })

  it('turns relative image references into legacy-root paths and keeps URLs', () => {
    expect(canonicalRef('../../images/th/position/[Th]-a.webp', 'coolyag/position/armpits/index.html')).toBe('coolyag/images/th/position/[Th]-a.webp')
    expect(canonicalRef('assets/images/logo.png', 'index.html')).toBe('assets/images/logo.png')
    expect(canonicalRef('/assets/images/logo.png', 'coolyag/en/index.html')).toBe('assets/images/logo.png')
    expect(canonicalRef('https://www.example.com/wp-content/uploads/2024/04/a.jpg', 'reviews/index.html')).toBe('https://www.example.com/wp-content/uploads/2024/04/a.jpg')
  })
  it('resolves legacy files, WordPress uploads and refuses the rest', () => {
    const roots = { legacyRoot: fx.root, wpUploadsRoot: fx.wpUploads }
    expect(resolveAsset('assets/images/logo-vsq.png', roots)).toMatchObject({ kind: 'file', source: 'legacy', listPath: 'assets/images/logo-vsq.png', exists: true })
    expect(resolveAsset('assets/images/th/promotion/gone.webp', roots)).toMatchObject({ kind: 'file', exists: false })
    expect(resolveAsset('https://www.example.com/wp-content/uploads/2024/04/review_%E0%B8%94%E0%B8%A3%E0%B8%B4%E0%B8%9B-06.jpg', roots)).toMatchObject({ kind: 'file', source: 'wp', listPath: '2024/04/review_ดริป-06.jpg' })
    expect(resolveAsset('https://www.example.com/wp-content/uploads/2024/04/a.jpg', { legacyRoot: fx.root, wpUploadsRoot: null })).toMatchObject({ kind: 'file', source: 'wp', exists: false })
    expect(resolveAsset('https://example.com/a.jpg', roots).kind).toBe('unsupported')
    expect(resolveAsset('../outside.png', roots).kind).toBe('unsupported')
    expect(resolveAsset('https://www.example.com/wp-content/uploads/../../secret.jpg', roots).kind).toBe('unsupported')
  })
  it('refuses an image reference with a backslash, which Windows would read as a folder separator', () => {
    const roots = { legacyRoot: fx.root, wpUploadsRoot: fx.wpUploads }
    expect(resolveAsset('a\\..\\..\\x.png', roots)).toMatchObject({ kind: 'unsupported', reason: expect.stringContaining('a\\..\\..\\x.png') })
    expect(resolveAsset('assets\\images\\logo-vsq.png', roots).kind).toBe('unsupported')
    expect(resolveAsset('https://www.example.com/wp-content/uploads/2024%5C..%5C..%5Cx.jpg', roots).kind).toBe('unsupported')
  })
  it('reads the whole fixture site', () => {
    const { site, issues } = readLegacySite(fx.root)
    expect(issues.filter((i) => i.level === 'fatal')).toEqual([])
    expect(site.pages).toHaveLength(34)
    expect(site.books.map((b) => [b.slug, b.dir, b.isRoot, b.layout])).toEqual([['main', null, true, 'main'], ['coolyag', 'coolyag', false, 'coolyag'], ['picolaser', 'picolaser', false, 'picolaser']])
    const cool = site.books[1]
    expect(cool.pages.map((p) => [p.kind, p.slug, p.locales])).toEqual([
      ['form', 'evaluation-form', ['th']], ['slides', 'knowledge', ['th', 'en', 'cn']],
      ['position', 'armpits', ['th', 'en', 'cn']], ['position', 'back', ['th', 'en', 'cn']], ['slides', 'promotion', ['th', 'en', 'cn']],
    ])
    expect(site.books[0].home.th!.background).toBe('assets/images/bg-home.jpg')
    expect(site.books[0].home.en!.background).toBeNull()
    expect(site.books[2].home.cn!.background).toBe('picolaser/images/home/cn/bg-home.jpg')
    expect(site.head.logo).toBe('assets/images/logo-vsq.png')
    expect(site.hotspotBoxes.back).toEqual({ x: 102, y: 1556, width: 282, height: 282 })
  })
  it('reports a class that differs between languages as information only', () => {
    const { issues } = readLegacySite(fx.root)
    expect(issues).toContainEqual(expect.objectContaining({ level: 'info', code: 'review-class-differs', where: '/cn/reviews/' }))
  })
  it('accepts per-language card images that are the same file content', () => {
    const { issues } = readLegacySite(fx.root)
    expect(issues.filter((i) => i.code === 'review-card-differs')).toEqual([])
  })
  it('stops when the local card files of a review differ in content between languages', async () => {
    const cards = path.join(fx.root, 'picolaser', 'images', 'reviews', 'en')
    await copyFile(path.join(cards, 'BA-thumbnail-2.jpg'), path.join(cards, 'BA-thumbnail-1.jpg'))
    const fatal = readLegacySite(fx.root).issues.filter((i) => i.code === 'review-card-differs')
    expect(fatal).toEqual([expect.objectContaining({ level: 'fatal', where: '/picolaser/en/reviews/', detail: expect.stringContaining('BA-thumbnail-1.jpg') })])
  })
  it('reports a review shown in one language and hidden in another as information only', async () => {
    await hideLastReviewItem(fx.root, 'en/reviews/index.html')
    const { issues } = readLegacySite(fx.root)
    expect(issues.filter((i) => i.code === 'review-visibility-differs')).toEqual([expect.objectContaining({ level: 'info', where: '/en/reviews/', detail: expect.stringContaining('รีวิวลำดับที่ 5') })])
    expect(issues.filter((i) => i.level === 'fatal')).toEqual([])
  })
  it('stops when a language has a different number of reviews', async () => {
    await removeLastReviewItem(fx.root, 'en/reviews/index.html')
    const { issues } = readLegacySite(fx.root)
    expect(issues).toContainEqual(expect.objectContaining({ level: 'fatal', code: 'review-count-differs', where: '/en/reviews/' }))
  })
  it('stops when a card image differs at the same position and says where', async () => {
    await replaceInFile(fx.root, 'cn/reviews/index.html', 'review_ดริปวิตามิน-06.jpg', 'another-card.jpg')
    const fatal = readLegacySite(fx.root).issues.filter((i) => i.code === 'review-card-differs')
    expect(fatal).toHaveLength(1)
    expect(fatal[0]).toMatchObject({ level: 'fatal', where: '/cn/reviews/' })
    expect(fatal[0].detail).toContain('another-card.jpg')
  })
  it('stops on a page of unknown kind and on a missing root home', async () => {
    await writeIndex(path.join(fx.root, 'odd'), '<html><body><main><p>x</p></main></body></html>')
    expect(readLegacySite(fx.root).issues).toContainEqual(expect.objectContaining({ level: 'fatal', code: 'unknown-page-kind', where: '/odd/' }))
    await rm(path.join(fx.root, 'index.html'))
    expect(readLegacySite(fx.root).issues).toContainEqual(expect.objectContaining({ level: 'fatal', code: 'no-root-home' }))
  })
  it('warns about a hotspot with no box in the stylesheet', async () => {
    await replaceInFile(fx.root, 'coolyag/knowledge/index.html', 'promotion-link-item back', 'promotion-link-item chest')
    expect(readLegacySite(fx.root).issues).toContainEqual(expect.objectContaining({ level: 'warning', code: 'hotspot-box-missing', where: '/coolyag/knowledge/' }))
  })
  it('stops on a review category code the back office would refuse, naming the option or the review', async () => {
    await replaceInFile(fx.root, 'reviews/index.html', 'value=".vitamin"', 'value=".Vitamin_Drip"')
    await replaceInFile(fx.root, 'reviews/index.html', 'review-beforeafter-item sculptra"', 'review-beforeafter-item Sculptra"')
    await replaceInFile(fx.root, 'picolaser/reviews/index.html', 'value=".sylfirm-xtra"', 'value=""')
    const fatal = readLegacySite(fx.root).issues.filter((i) => i.code === 'review-category-invalid')
    expect(fatal).toEqual([
      expect.objectContaining({ level: 'fatal', where: '/reviews/', detail: expect.stringContaining('Vitamin_Drip') }),
      expect.objectContaining({ level: 'fatal', where: '/reviews/', detail: expect.stringContaining('Sculptra') }),
      expect.objectContaining({ level: 'fatal', where: '/picolaser/reviews/', detail: expect.stringContaining('Sylfirm Xtra') }),
    ])
  })
  it('stops on a book folder name that cannot be a book slug', async () => {
    const home = read(fx.root, 'picolaser/index.html')
    await writeIndex(path.join(fx.root, 'Pico_Laser'), home)
    await writeIndex(path.join(fx.root, 'admin'), home)
    const fatal = readLegacySite(fx.root).issues.filter((i) => i.code === 'book-slug-invalid')
    expect(fatal.map((i) => [i.level, i.where]).sort()).toEqual([['fatal', '/Pico_Laser/'], ['fatal', '/admin/']])
    expect(fatal.every((i) => /[ก-๙]/.test(i.detail))).toBe(true)
  })
  it('stops on a page folder name that cannot be a page slug, and on a system route name in the main book only', async () => {
    await writeIndex(path.join(fx.root, 'coolyag', 'Knowledge_2'), read(fx.root, 'coolyag/knowledge/index.html'))
    await writeIndex(path.join(fx.root, 'coolyag', 'position', 'Arm_Pits'), read(fx.root, 'coolyag/position/armpits/index.html'))
    await writeIndex(path.join(fx.root, 'admin'), read(fx.root, 'promotion/index.html'))
    await writeIndex(path.join(fx.root, 'coolyag', 'media'), read(fx.root, 'coolyag/knowledge/index.html'))
    const fatal = readLegacySite(fx.root).issues.filter((i) => i.code === 'page-slug-invalid')
    expect(fatal.map((i) => [i.level, i.where]).sort()).toEqual([['fatal', '/admin/'], ['fatal', '/coolyag/Knowledge_2/'], ['fatal', '/coolyag/position/Arm_Pits/']])
  })
  it('stops on a form page with no action URL', async () => {
    await replaceInFile(fx.root, 'coolyag/evaluation-form/index.html', 'https://docs.google.com/forms/u/0/d/e/FORM_KEY/formResponse', '')
    expect(readLegacySite(fx.root).issues).toContainEqual(expect.objectContaining({ level: 'fatal', code: 'form-action-missing', where: '/coolyag/evaluation-form/' }))
  })
  it('stops on a page whose old URL the new URL scheme cannot express', async () => {
    await writeIndex(path.join(fx.root, 'coolyag', 'knowledge', 'more'), read(fx.root, 'coolyag/knowledge/index.html'))
    await writeIndex(path.join(fx.root, 'coolyag', 'armpits'), read(fx.root, 'coolyag/position/armpits/index.html'))
    await writeIndex(path.join(fx.root, 'coolyag', 'position', 'promo'), read(fx.root, 'coolyag/promotion/index.html'))
    const fatal = readLegacySite(fx.root).issues.filter((i) => i.code === 'page-path-unsupported')
    expect(fatal.map((i) => [i.level, i.where]).sort()).toEqual([['fatal', '/coolyag/armpits/'], ['fatal', '/coolyag/knowledge/more/'], ['fatal', '/coolyag/position/promo/']])
  })
  it('stops on a home page inside the folder of another page', async () => {
    await writeIndex(path.join(fx.root, 'coolyag', 'extra'), read(fx.root, 'coolyag/index.html'))
    expect(readLegacySite(fx.root).issues).toContainEqual(expect.objectContaining({ level: 'fatal', code: 'home-not-at-book-root', where: '/coolyag/extra/' }))
  })

  // The real site: skipped when the legacy folder is not above the app (for example on another machine).
  const REAL = path.resolve(process.cwd(), '..')
  describe.skipIf(!fs.existsSync(path.join(REAL, 'coolyag', 'position')))('the real legacy site (structure as of 2026-12-03)', () => {
    it('is read without fatal problems and with every page classified', () => {
      const { site, issues } = readLegacySite(REAL)
      expect(issues.filter((i) => i.level === 'fatal')).toEqual([])
      expect(site.pages).toHaveLength(73)
      expect(site.books.map((b) => b.slug)).toEqual(['main', 'coolyag', 'picolaser'])
      const kinds = (slug: string) => site.books.find((b) => b.slug === slug)!.pages.map((p) => p.kind).sort()
      expect(kinds('main')).toEqual(['reviews', 'slides'])
      expect(kinds('coolyag').filter((k) => k === 'position')).toHaveLength(15)
      expect(Object.keys(site.hotspotBoxes)).toHaveLength(15)
      const reviews = site.books[0].pages.find((p) => p.kind === 'reviews')
      expect(reviews && reviews.kind === 'reviews' && reviews.content.th!.items.length).toBeGreaterThanOrEqual(100)
    })
  })
})
