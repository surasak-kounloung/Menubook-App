import fs from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { resolvePage } from '@/lib/resolvePage'
import type { Locale } from '@/lib/urls'
import { runImport, type ImportOptions } from '@/migration/import/runImport'
import { formatReport, type ImportReport } from '@/migration/report'
import type { Media, ReviewCategory } from '@/payload-types'
import { buildLegacyFixture, removeLastReviewItem, type LegacyFixture } from '../helpers/legacyFixture'
import { createBook, getTestPayload, resetDb } from '../helpers/testPayload'

let payload: Payload
let tmp: string
let otherTmp: string
let fx: LegacyFixture

beforeAll(async () => {
  payload = await getTestPayload()
  tmp = await mkdtemp(path.join(os.tmpdir(), 'menubook-legacy-'))
  otherTmp = await mkdtemp(path.join(os.tmpdir(), 'menubook-legacy-'))
})

afterAll(async () => {
  await rm(tmp, { recursive: true, force: true })
  await rm(otherTmp, { recursive: true, force: true })
})

const opts = (over: Partial<ImportOptions> = {}): ImportOptions => ({ legacyRoot: fx.root, wpUploadsRoot: fx.wpUploads, fresh: false, confirmWipe: null, dryRun: false, ...over })
/** The reviews of a book in display order, with relations populated. */
const reviewsOf = async (slug: string, locale: Locale) =>
  (await payload.find({ collection: 'reviews', where: { 'book.slug': { equals: slug } }, sort: '_order', locale, depth: 1, pagination: false })).docs

it('keeps other languages of a localized label inside a plain array only when row ids are sent', async () => {
  await resetDb(payload); const main = await createBook(payload, 'main', { isRoot: true })
  const page = await payload.create({ collection: 'review-pages', locale: 'th', data: { book: main.id, slug: 'reviews', locales: ['th', 'en', 'cn'], filterGroups: [{ label: 'ไทย', twoColumn: true, categories: [] }] } })
  const rows = (await payload.findByID({ collection: 'review-pages', id: page.id, locale: 'th', depth: 0 })).filterGroups!
  await payload.update({ collection: 'review-pages', id: page.id, locale: 'en', data: { filterGroups: [{ id: rows[0].id, label: 'English', twoColumn: true, categories: [] }] } })
  const read = async (locale: Locale) => (await payload.findByID({ collection: 'review-pages', id: page.id, locale, depth: 0 })).filterGroups![0].label
  expect([await read('th'), await read('en')]).toEqual(['ไทย', 'English'])
})

describe('a full import of the fixture', () => {
  let report: ImportReport
  beforeAll(async () => { await resetDb(payload); fx = await buildLegacyFixture(tmp); report = await runImport(payload, opts()) }, 180_000)

  it('reports what it created', () => {
    expect(report.ok).toBe(true)
    expect(report.database).toBe('menubook_test')
    expect(report.counts).toMatchObject({ books: 3, slidePages: 4, reviewPages: 2, positionPages: 2, formPages: 1, reviews: 6, reviewCategories: 5 })
    expect(report.pages).toHaveLength(34)
    expect(report.pages.find((p) => p.urlPath === '/promotion/')).toEqual({ urlPath: '/promotion/', kind: 'slides', legacyItems: 4, imported: 3 })
    expect(report.pages.find((p) => p.urlPath === '/reviews/')).toEqual({ urlPath: '/reviews/', kind: 'reviews', legacyItems: 5, imported: 4 })
    expect(report.pages.find((p) => p.urlPath === '/coolyag/')).toMatchObject({ kind: 'home', legacyItems: null, imported: null })
  })
  it('lists missing files once each, relative to their source', () => {
    expect(report.missingLegacyFiles).toEqual(['assets/images/th/promotion/gone.webp'])
    expect(report.missingWpFiles).toEqual(['2024/04/review-sculptra-card.jpg'])
    expect(report.skipped).toContainEqual({ what: 'review', where: '/reviews/', reason: expect.stringContaining('review-sculptra-card.jpg') })
  })
  it('creates categories from the filter and from stray classes, fixing the known typo', async () => {
    const cats = (await payload.find({ collection: 'review-categories', where: { 'book.slug': { equals: 'main' } }, sort: 'createdAt', locale: 'cn', depth: 0 })).docs
    expect(cats.map((c) => c.code)).toEqual(['filler-undereye', 'filler-marionette-line', 'vitamin', 'sculptra'])
    expect(cats[0].label).toBe('眼下玻尿酸')
    expect(cats[3].label).toBe('sculptra')
  })
  it('imports reviews in order with shared categories and per-language texts', async () => {
    const th = await reviewsOf('main', 'th'); const cn = await reviewsOf('main', 'cn')
    const all = ['th', 'en', 'cn']
    expect(th.map((r) => [(r.categories as ReviewCategory[]).map((c) => c.code), r.showIn])).toEqual([
      [['vitamin'], all], [['filler-undereye', 'filler-marionette-line'], all], [['filler-undereye'], []], [['filler-undereye'], all],
    ])
    expect(th[0].tags!.map((t) => t.text)).toEqual(['ดริปวิตามิน'])
    expect(cn[0].tags!.map((t) => t.text)).toEqual(['美白维生素点滴'])
    expect((cn[3].categories as ReviewCategory[]).map((c) => c.code)).toEqual(['filler-undereye'])
    expect((cn[0].popupImage as Media).filename).toMatch(/^review-vitamin-CH-/)
    expect((th[0].popupImage as Media).filename).toMatch(/^review_ดริปวิตามิน-06-full-/)
    expect((th[0].cardImage as Media).id).toBe((cn[0].cardImage as Media).id)
  })
  it('imports filter groups with labels in every language', async () => {
    const read = async (locale: Locale) => (await payload.find({ collection: 'review-pages', where: { 'book.slug': { equals: 'main' } }, locale, depth: 1 })).docs[0]
    const th = await read('th'); const en = await read('en')
    expect([th.heading, en.heading]).toEqual(['รีวิว จากผู้รับบริการจริง', 'Customer Reviews'])
    expect(th.filterGroups!.map((g) => [g.label, g.twoColumn, (g.categories as ReviewCategory[]).map((c) => c.code)])).toEqual([['โปรแกรมฉีดฟิลเลอร์', true, ['filler-undereye', 'filler-marionette-line']], ['วิตามิน', false, ['vitamin']]])
    expect(en.filterGroups!.map((g) => g.label)).toEqual(['Filler Programs', 'Vitamins'])
  })
  it('shares one image between languages when the files are identical', async () => {
    const th = await reviewsOf('picolaser', 'th'); const en = await reviewsOf('picolaser', 'en')
    expect(th).toHaveLength(2)
    expect((th[0].popupImage as Media).id).toBe((en[0].popupImage as Media).id)
  })
  it('links navigation and home buttons to the review page once it exists', async () => {
    const cn = (await payload.find({ collection: 'books', where: { slug: { equals: 'main' } }, locale: 'cn', depth: 1 })).docs[0]
    expect(cn.nav!.map((n) => n.label)).toEqual(['主页', '促销活动', '前后对比图 Before - After'])
    expect(cn.nav![2].link).toMatchObject({ type: 'internal', page: { relationTo: 'review-pages' } })
    expect(cn.home!.menuButtons!.map((b) => (b.link!.page as { relationTo: string }).relationTo)).toEqual(['slide-pages', 'review-pages'])
    const pico = (await payload.find({ collection: 'books', where: { slug: { equals: 'picolaser' } }, locale: 'en', depth: 0 })).docs[0]
    expect(pico.home!.menuButtons!.map((b) => [b.label, b.labelAccent])).toEqual([['Special', 'Promotion!'], ['Reviews', 'Before-After']])
    expect(report.skipped.filter((s) => s.what === 'nav-item' || s.what === 'menu-button')).toEqual([])
  })
  it('leaves every imported page reachable by its old URL', async () => {
    for (const row of report.pages) {
      const segments = row.urlPath.split('/').filter(Boolean)
      expect(await resolvePage(payload, segments), row.urlPath).not.toBeNull()
    }
  })
  it('tells where the image files went', () => {
    const mediaDir = path.resolve(process.env.MEDIA_DIR!)
    expect(report.mediaDir).toBe(mediaDir)
    expect(formatReport(report)).toContain(mediaDir)
  })
  it('formats a Thai summary that names the missing files', () => {
    const text = formatReport(report)
    expect(text).toContain('menubook_test')
    expect(text).toContain('assets/images/th/promotion/gone.webp')
    expect(text).toContain('2024/04/review-sculptra-card.jpg')
    expect(text).toMatch(/[ก-๙]/)
  })
})

it('refuses to run again on top of the imported content, then replaces it with --fresh', async () => {
  await expect(runImport(payload, opts())).rejects.toMatchObject({ code: 'content-exists' })
  // Files in MEDIA_DIR and its date folders.
  const mediaFiles = () => fs.readdirSync(path.resolve(process.env.MEDIA_DIR!), { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).length
  const before = { media: (await payload.count({ collection: 'media' })).totalDocs, files: mediaFiles() }
  const again = await runImport(payload, opts({ fresh: true, confirmWipe: 'menubook_test' }))
  expect(again.counts).toMatchObject({ books: 3, reviews: 6, reviewCategories: 5 })
  expect((await payload.count({ collection: 'media' })).totalDocs).toBe(before.media)
  expect(mediaFiles()).toBe(before.files)
}, 180_000)
it('stops before writing anything when the legacy data is inconsistent', async () => {
  await resetDb(payload); const bad = await buildLegacyFixture(otherTmp)
  await removeLastReviewItem(bad.root, 'en/reviews/index.html')
  const report = await runImport(payload, opts({ legacyRoot: bad.root, wpUploadsRoot: bad.wpUploads }))
  expect(report.ok).toBe(false)
  expect(report.issues).toContainEqual(expect.objectContaining({ level: 'fatal', code: 'review-count-differs' }))
  expect((await payload.count({ collection: 'books' })).totalDocs).toBe(0)
  expect((await payload.count({ collection: 'media' })).totalDocs).toBe(0)
})
it('a dry run lists every missing file and writes nothing', async () => {
  await resetDb(payload)
  const report = await runImport(payload, opts({ wpUploadsRoot: null, dryRun: true }))
  expect(report.ok).toBe(true)
  expect(report.dryRun).toBe(true)
  expect(report.missingLegacyFiles).toEqual(['assets/images/th/promotion/gone.webp'])
  expect(report.missingWpFiles.length).toBeGreaterThan(5)
  expect(report.missingWpFiles).toEqual([...new Set(report.missingWpFiles)].sort())
  expect(report.pages.every((p) => p.imported === null)).toBe(true)
  expect((await payload.count({ collection: 'media' })).totalDocs).toBe(0)
})
it('lists the same missing files after a real run as after a dry run, popups of skipped reviews included', async () => {
  await resetDb(payload); const bad = await buildLegacyFixture(otherTmp)
  // The sculptra review is skipped for its missing card; now its popup is missing too.
  await rm(path.join(bad.wpUploads, '2024', '04', 'review-sculptra-full.jpg'))
  const dry = await runImport(payload, opts({ legacyRoot: bad.root, wpUploadsRoot: bad.wpUploads, dryRun: true }))
  const real = await runImport(payload, opts({ legacyRoot: bad.root, wpUploadsRoot: bad.wpUploads }))
  expect(real.missingWpFiles).toEqual(dry.missingWpFiles)
  expect(real.missingWpFiles).toEqual(['2024/04/review-sculptra-card.jpg', '2024/04/review-sculptra-full.jpg'])
  expect(real.missingLegacyFiles).toEqual(dry.missingLegacyFiles)
}, 180_000)
it('still lists the missing files of what was read when the legacy data stops the import', async () => {
  await resetDb(payload); const bad = await buildLegacyFixture(otherTmp)
  await removeLastReviewItem(bad.root, 'en/reviews/index.html')
  const report = await runImport(payload, opts({ legacyRoot: bad.root, wpUploadsRoot: null }))
  expect(report.ok).toBe(false)
  expect(report.missingLegacyFiles).toEqual(['assets/images/th/promotion/gone.webp'])
  expect(report.missingWpFiles).toContain('2024/04/review-sculptra-card.jpg')
  expect(report.missingWpFiles).toContain('2024/04/review-sculptra-full.jpg')
  expect(formatReport(report)).toContain('assets/images/th/promotion/gone.webp')
})
it('a dry run does not need a readable database name', async () => {
  await resetDb(payload); const other = await buildLegacyFixture(otherTmp)
  const original = process.env.DATABASE_URL
  try {
    process.env.DATABASE_URL = 'postgres://u:secret@host:5432/'
    const report = await runImport(payload, opts({ legacyRoot: other.root, wpUploadsRoot: other.wpUploads, dryRun: true }))
    expect(report.ok).toBe(true)
    expect(report.database).toBe('')
  } finally {
    process.env.DATABASE_URL = original
  }
})
it('without the WordPress copy it still imports everything else', async () => {
  await resetDb(payload)
  const report = await runImport(payload, opts({ wpUploadsRoot: null }))
  expect(report.ok).toBe(true)
  expect(report.counts).toMatchObject({ books: 3, slidePages: 4, reviewPages: 2, reviews: 2 })
  expect(report.pages.find((p) => p.urlPath === '/reviews/')).toMatchObject({ legacyItems: 5, imported: 0 })
}, 180_000)
