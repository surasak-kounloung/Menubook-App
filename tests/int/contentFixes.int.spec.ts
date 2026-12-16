import { existsSync } from 'node:fs'
import path from 'node:path'
import type { Payload } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'

import { hashedFilename } from '@/lib/hashedFilename'
import { APPEND_REVIEW } from '@/lib/reviewOrder'
import { WP_UPLOADS_PREFIX } from '@/migration/assets'
import { categoryCode, ROOT_BOOK_SLUG } from '@/migration/constants'
import { applyContentFixes, formatFixSummary, originalFilename } from '@/migration/fixes/applyFixes'
import { CONTENT_FIXES, type ContentFixes } from '@/migration/fixes/contentFixes'
import { translateAlt } from '@/migration/fixes/translate'
import { readLegacySite } from '@/migration/legacy/site'
import type { LegacyReviews } from '@/migration/legacy/types'
import type { Book } from '@/payload-types'
import { makeImage, uploadImage } from '../helpers/images'
import { createBook, getTestPayload, resetDb } from '../helpers/testPayload'

const alt = CONTENT_FIXES.alt

describe('translating a Thai alt text', () => {
  it('translates each treatment and keeps its amount', () => {
    const thai = 'รีวิว ฟิลเลอร์ใต้ตา 2 CC + ร่องแก้ม 1 CC + Ulthera 400 Line + โบท็อกซ์ลดริ้วรอย 100 U'
    expect(translateAlt(thai, 'en', alt)).toBe('Review: Under eye filler 2 CC + Laugh line filler 1 CC + Ulthera 400 Line + Wrinkle Reducing Botox 100 U')
    expect(translateAlt(thai, 'cn', alt)).toBe('案例：眼下玻尿酸 2 CC + 法令纹玻尿酸 1 CC + 美版超声刀 400 Line + 除皱肉毒素 100 U')
  })

  it('takes the longest name that starts a part', () => {
    const thai = 'รีวิว ร้อยไหม PCL ปรับหน้าเรียว 4 เส้น + ร้อยไหมก้างปลา 6 เส้น + ร้อยไหม 10 เส้น'
    expect(translateAlt(thai, 'en', alt)).toBe('Review: PCL Thread Lifting for a slimmer face 4 threads + Barbed Thread 6 threads + Thread Lifting 10 threads')
    expect(translateAlt(thai, 'cn', alt)).toBe('案例：线雕 PCL 瘦脸 4 根 + 锯齿线雕 6 根 + 埋线提升 10 根')
  })

  it('translates amounts per side, vials and doctors', () => {
    expect(translateAlt('รีวิว Sculptra 1 ขวด + ฟิลเลอร์ขมับ ข้างละ 1 CC', 'en', alt)).toBe('Review: Sculptra 1 vial + Temple filler 1 CC per side')
    expect(translateAlt('รีวิว Sculptra 1 ขวด + ฟิลเลอร์ขมับ ข้างละ 1 CC', 'cn', alt)).toBe('案例：童颜针 1 瓶 + 太阳穴玻尿酸 每侧 1 CC')
    expect(translateAlt('รีวิว ปากกาลดน้ำหนัก หมอกันต์', 'en', alt)).toBe('Review: Weight Loss Pen, Dr. Kan')
    expect(translateAlt('รีวิว ปากกาลดน้ำหนัก หมอกันต์', 'cn', alt)).toBe('案例：减肥针 Kan医生')
  })

  it('keeps a text without the opening word as it is when every part is known', () => {
    expect(translateAlt('Sylfirm Xtra', 'cn', alt)).toBe('Sylfirm Xtra')
  })

  it('gives up on any part it does not know, rather than half translating', () => {
    expect(translateAlt('รีวิว ฟิลเลอร์ใต้ตา 2 CC + ฟิลเลอร์จมูก 1 CC', 'en', alt)).toBeNull()
    expect(translateAlt('รีวิว ฟิลเลอร์ใต้ตา 2 ml', 'en', alt)).toBeNull()
    expect(translateAlt('รีวิว ปากกาลดน้ำหนัก หมอใหม่', 'en', alt)).toBeNull()
    // A name must end where a word ends: "ร้อยไหมก้างปลาX" is not "ร้อยไหม" or "ร้อยไหมก้างปลา".
    expect(translateAlt('รีวิว ร้อยไหมก้างปลาX 6 เส้น', 'en', alt)).toBeNull()
  })
})

describe('the file name a card picture had before the upload', () => {
  it('drops the hash the upload put before the extension, and nothing else', () => {
    for (const name of ['เคส60_Case60.jpg', '07-PV-VSQ23A011_เคสหมอเบนซ์-350x265-1.jpg', 'cafe-0123abcd.png', 'file', 'r1.png']) {
      expect(originalFilename(hashedFilename(name, Buffer.from(name))), name).toBe(name)
    }
    expect(originalFilename('no-hash.jpg')).toBe('no-hash.jpg')
  })
})

const LEGACY = path.resolve('..')
// The legacy site lives next to the app only on a machine that still has it; without it these checks have nothing to read.
const hasLegacy = existsSync(path.join(LEGACY, 'index.html'))

describe.runIf(hasLegacy)('the corrections against the legacy site in this repository', () => {
  const site = readLegacySite(LEGACY).site
  const reviewPages = site.books.flatMap((book) =>
    book.pages.flatMap((page) => (page.kind === 'reviews' && page.content.th ? [{ book, th: page.content.th as LegacyReviews }] : [])),
  )
  const thTag = (text: string) => CONTENT_FIXES.thTagRenames[text] ?? text
  const thLabel = (text: string) => CONTENT_FIXES.thLabelRenames[text] ?? text
  /** The file name of a card picture, as the import names the file it uploads (WordPress addresses are %-encoded). */
  const cardName = (ref: string) => {
    const name = path.posix.basename(ref.split(/[?#]/)[0])
    return WP_UPLOADS_PREFIX.test(ref) ? decodeURIComponent(name) : name
  }
  /** Each item of a Thai page with the review fix that is for it, found as the fixes find reviews: by card picture. */
  const withFixes = (th: LegacyReviews, book: string) =>
    th.items.map((item) => ({ item, fix: CONTENT_FIXES.books[book]?.reviews.find((f) => f.card === cardName(item.cardImage)) }))

  it('finds the reviews pages of the main book and of picolaser', () => {
    expect(reviewPages.map(({ book }) => book.slug).sort()).toEqual([ROOT_BOOK_SLUG, 'picolaser'])
  })

  it('has every Thai tag, filter option and group heading in its dictionaries', () => {
    for (const { th } of reviewPages) {
      for (const item of th.items) for (const tag of item.tags) expect(CONTENT_FIXES.terms, `tag "${tag}"`).toHaveProperty([thTag(tag)])
      for (const group of th.groups) {
        expect(CONTENT_FIXES.groupTerms, `group "${group.label}"`).toHaveProperty([group.label])
        for (const option of group.options) expect(CONTENT_FIXES.terms, `option "${option.label}"`).toHaveProperty([thLabel(option.label)])
      }
    }
  })

  it('translates every Thai alt text, corrected ones included, into both languages', () => {
    for (const { book, th } of reviewPages) {
      for (const { item, fix } of withFixes(th, book.slug)) {
        const text = fix?.newAlt ?? item.alt
        expect(translateAlt(text, 'en', alt), text).not.toBeNull()
        expect(translateAlt(text, 'cn', alt), text).not.toBeNull()
      }
    }
  })

  it('matches each review it corrects to exactly one item of the Thai page, with categories and tags that exist', () => {
    const { th } = reviewPages.find(({ book }) => book.slug === ROOT_BOOK_SLUG)!
    const codes = new Set([...th.groups.flatMap((g) => g.options.map((o) => categoryCode(o.code))), ...th.items.flatMap((i) => i.classes.map(categoryCode))])
    for (const fix of CONTENT_FIXES.books[ROOT_BOOK_SLUG].reviews) {
      const matches = th.items.filter((item) => cardName(item.cardImage) === fix.card)
      expect(matches.map((item) => item.alt), fix.card).toEqual([fix.alt])
      for (const code of fix.categories ?? []) expect(codes.has(code), code).toBe(true)
      for (const tag of fix.tags ?? []) expect(CONTENT_FIXES.terms, `tag "${tag}"`).toHaveProperty([thTag(tag)])
    }
    // No two reviews share a card picture, so a card names one review.
    const cards = th.items.map((item) => cardName(item.cardImage))
    expect(cards.length).toBe(new Set(cards).size)
    for (const { code, after } of CONTENT_FIXES.books[ROOT_BOOK_SLUG].addToFilter) expect([codes.has(code), codes.has(after)]).toEqual([true, true])
  })

  it('leaves every review of the main book with exactly the categories its Thai tags name', () => {
    const { th } = reviewPages.find(({ book }) => book.slug === ROOT_BOOK_SLUG)!
    // A category's Thai label: its filter option's, or its code when no option has it (as the import does), corrected.
    const labelOf = new Map<string, string>()
    for (const item of th.items) for (const c of item.classes) labelOf.set(categoryCode(c), thLabel(categoryCode(c)))
    for (const group of th.groups) for (const option of group.options) labelOf.set(categoryCode(option.code), thLabel(option.label))
    const wrong: string[] = []
    withFixes(th, ROOT_BOOK_SLUG).forEach(({ item, fix }, index) => {
      const final = [...new Set(fix?.categories ?? item.classes.map(categoryCode))].sort()
      const tags = new Set((fix?.tags ?? item.tags).map(thTag))
      const named = [...labelOf].filter(([, label]) => tags.has(label)).map(([code]) => code).sort()
      if (final.join() !== named.join()) wrong.push(`#${index + 1} ${item.alt}: ${final.join(' ')} / tags name ${named.join(' ')}`)
    })
    expect(wrong).toEqual([])
  })
})

describe('applying the corrections to a database', () => {
  let payload: Payload
  let main: Book
  const ids: Record<string, number> = {}
  const reviewIds: number[] = []

  const FILLER_GROUP = 'โปรแกรมฉีดฟิลเลอร์'
  const fixes: ContentFixes = {
    ...CONTENT_FIXES,
    books: {
      [ROOT_BOOK_SLUG]: {
        reviews: [
          { card: 'r1.png', alt: 'รีวิว ฟิลเลอร์ใต้ตา 3 CC + ฟิลเลอร์แก้มตอบ 4 CC', categories: ['filler-undereye', 'filler-sunkencheek'] },
          { card: 'r2.png', alt: 'รีวิว Hifu 700 Line', categories: ['hifu'] },
          { card: 'r3.png', alt: 'รีวิว Hifu 700 Line', categories: ['hifu', 'filler-undereye'], tags: ['Hifu Ultraformer III', 'ฟิลเลอร์ใต้ตา'] },
          { card: 'r4.png', alt: 'รีวิว ฟิลเลอร์ใต้ตา 2 CC + ร่องแก้ม 1 CC', newAlt: 'รีวิว ฟิลเลอร์ใต้ตา 2 CC + Midface 2 CC' },
          // Corrected to the alt text two other reviews have: still found by its card when run again.
          { card: 'r5.png', alt: 'รีวิว ฟิลเลอร์ใต้ตา 1 CC', newAlt: 'รีวิว Hifu 700 Line' },
          { card: 'shared.png', alt: 'รีวิว Hifu 200 Line', categories: ['filler-cheek'] },
          { card: 'r8.png', alt: 'รีวิว Hifu 400 Line', categories: ['filler-cheek'] },
          { card: 'none.png', alt: 'รีวิว ที่ไม่มีอยู่', categories: ['hifu'] },
        ],
        addToFilter: [{ code: 'filler-sunkencheek', after: 'filler-cheek' }],
        removeUnused: ['ultraformer'],
      },
    },
  }

  /** The fixes that find no review, two, or one with another alt text are left out, every time. */
  const SKIPPED = () => [
    `พบรีวิวที่รูปการ์ดชื่อ shared.png (สมุด ${ROOT_BOOK_SLUG}) 2 รายการ (ID ${reviewIds[5]}, ${reviewIds[6]}) ไม่รู้ว่าเป็นรายการไหน จึงไม่ได้แก้`,
    `รีวิวที่รูปการ์ดชื่อ r8.png (สมุด ${ROOT_BOOK_SLUG}) คือรีวิว ID ${reviewIds[7]} แต่ alt เป็น "รีวิว Hifu 300 Line" ไม่ใช่ "รีวิว Hifu 400 Line" ตามที่คาดไว้ จึงไม่ได้แก้รีวิวนี้`,
    `ไม่พบรีวิวที่รูปการ์ดชื่อ none.png (สมุด ${ROOT_BOOK_SLUG}) จึงไม่ได้แก้รีวิวนี้`,
  ]

  const category = async (code: string, labels: { th: string; en?: string; cn?: string }) => {
    const doc = await payload.create({ collection: 'review-categories', locale: 'th', data: { book: main.id, code, label: labels.th } })
    for (const locale of ['en', 'cn'] as const) {
      const label = labels[locale]
      if (label) await payload.update({ collection: 'review-categories', id: doc.id, locale, data: { label } })
    }
    ids[code] = doc.id
  }
  const images = new Map<string, number>()
  const card = async (name: string) => {
    if (!images.has(name)) {
      const data = await makeImage({ width: 20, height: 15, format: 'png', seed: images.size + 1 })
      images.set(name, (await uploadImage(payload, name, data, 'image/png')).id)
    }
    return images.get(name)!
  }
  const review = async (thai: string, codes: string[], tags: { th: string[]; en?: string[]; cn?: string[] }, cardName: string) => {
    const image = await card(cardName)
    const doc = await payload.create({
      collection: 'reviews',
      locale: 'th',
      data: { book: main.id, alt: thai, cardImage: image, categories: codes.map((code) => ids[code]), tags: tags.th.map((text) => ({ text })) },
      // Seeded in display order: append, do not put each one on top.
      context: { [APPEND_REVIEW]: true },
    })
    for (const locale of ['en', 'cn'] as const) {
      await payload.update({ collection: 'reviews', id: doc.id, locale, data: { alt: thai, tags: (tags[locale] ?? []).map((text) => ({ text })) } })
    }
    reviewIds.push(doc.id)
  }
  const read = (id: number, locale: 'th' | 'en' | 'cn') => payload.findByID({ collection: 'reviews', id, locale, fallbackLocale: false, depth: 0 })
  const codesOf = async (id: number) => {
    const doc = await read(id, 'th')
    const byId = new Map(Object.entries(ids).map(([code, value]) => [value, code]))
    return (doc.categories ?? []).map((c) => byId.get(typeof c === 'number' ? c : c.id))
  }
  const filterPage = async (locale: 'th' | 'en' | 'cn') =>
    (await payload.find({ collection: 'review-pages', locale, fallbackLocale: false, depth: 0 })).docs[0]

  beforeAll(async () => {
    payload = await getTestPayload()
    await resetDb(payload)
    main = await createBook(payload, ROOT_BOOK_SLUG, { isRoot: true })
    await category('filler-undereye', { th: 'ฟิลเลอร์ใต้ตา', en: 'Under eye filer' })
    await category('filler-cheek', { th: 'ฟิลเลอร์ร่องแก้ม', en: 'Laugh line filler', cn: '法令纹玻尿酸' })
    await category('filler-sunkencheek', { th: 'filler-sunkencheek' })
    await category('hifu', { th: 'Hifu Ultraformer III', en: 'Hifu Ultraformer III', cn: '7D 聚拉提' })
    await category('ultraformer', { th: 'ultraformer' })
    const page = await payload.create({
      collection: 'review-pages',
      locale: 'th',
      data: {
        book: main.id,
        slug: 'reviews',
        locales: ['th', 'en', 'cn'],
        filterGroups: [
          { label: FILLER_GROUP, twoColumn: true, categories: [ids['filler-undereye'], ids['filler-cheek']] },
          { label: 'Hifu Ultraformer III', categories: [ids.hifu] },
        ],
      },
    })
    const rows = (await payload.findByID({ collection: 'review-pages', id: page.id, locale: 'th', depth: 0 })).filterGroups ?? []
    await payload.update({
      collection: 'review-pages',
      id: page.id,
      locale: 'en',
      data: { filterGroups: rows.map((row, i) => ({ ...row, label: ['Program Filler', 'Hifu Ultraformer III'][i] })) },
    })
    await review('รีวิว ฟิลเลอร์ใต้ตา 3 CC + ฟิลเลอร์แก้มตอบ 4 CC', ['filler-undereye', 'filler-cheek'], { th: ['ฟิลเลอร์ใต้ตา', 'ฟิลเลอร์แก้มตอบ'], en: ['Under eye filler'], cn: ['眼下玻尿酸'] }, 'r1.png')
    await review('รีวิว Hifu 700 Line', ['ultraformer'], { th: ['Hifu Ultraformer III'] }, 'r2.png')
    await review('รีวิว Hifu 700 Line', ['filler-undereye'], { th: ['Hifu Ultraformer III', 'ร้อยไหมก้างปลา'] }, 'r3.png')
    await review('รีวิว ฟิลเลอร์ใต้ตา 2 CC + ร่องแก้ม 1 CC', ['filler-undereye'], { th: ['ฟิลเลอร์ใต้ตา', 'Mid Face'] }, 'r4.png')
    await review('รีวิว ฟิลเลอร์ใต้ตา 1 CC', ['hifu'], { th: ['Hifu Ultraformer III'] }, 'r5.png')
    await review('รีวิว Hifu 200 Line', ['hifu'], { th: ['Hifu Ultraformer III'] }, 'shared.png')
    await review('รีวิว Hifu 200 Line', ['hifu'], { th: ['Hifu Ultraformer III'] }, 'shared.png')
    await review('รีวิว Hifu 300 Line', ['hifu'], { th: ['Hifu Ultraformer III'] }, 'r8.png')
    await payload.updateGlobal({ slug: 'site-settings', locale: 'cn', data: { metaTitle: '自己的标题' } })
  }, 120_000)

  it('a dry run lists the corrections and writes nothing', async () => {
    const report = await applyContentFixes(payload, { dryRun: true, fixes })
    expect(report.dryRun).toBe(true)
    expect(report.changes.length).toBeGreaterThan(0)
    expect(report.changes.map((c) => c.text)).toContain(`ลบหมวด ultraformer (สมุด ${ROOT_BOOK_SLUG}) ที่ไม่มีรีวิวใช้แล้ว`)
    expect(await codesOf(reviewIds[1])).toEqual(['ultraformer'])
    expect((await read(reviewIds[0], 'en')).tags?.map((t) => t.text)).toEqual(['Under eye filler'])
    expect((await payload.count({ collection: 'review-categories' })).totalDocs).toBe(5)
    expect((await payload.findGlobal({ slug: 'site-settings', locale: 'en', fallbackLocale: false })).metaTitle ?? null).toBeNull()
  })

  it('corrects categories, tags, alt texts, the filter and the default title', async () => {
    const report = await applyContentFixes(payload, { fixes })
    expect(report.skipped).toEqual(SKIPPED())

    expect(await codesOf(reviewIds[0])).toEqual(['filler-undereye', 'filler-sunkencheek'])
    expect(await codesOf(reviewIds[1])).toEqual(['hifu'])
    expect(await codesOf(reviewIds[2])).toEqual(['hifu', 'filler-undereye'])
    for (const id of reviewIds.slice(5)) expect(await codesOf(id)).toEqual(['hifu'])
    expect(await payload.find({ collection: 'review-categories', where: { code: { equals: 'ultraformer' } } })).toMatchObject({ totalDocs: 0 })

    const retagged = { th: await read(reviewIds[2], 'th'), en: await read(reviewIds[2], 'en') }
    expect(retagged.th.tags?.map((t) => t.text)).toEqual(['Hifu Ultraformer III', 'ฟิลเลอร์ใต้ตา'])
    expect(retagged.en.tags?.map((t) => t.text)).toEqual(['Hifu Ultraformer III', 'Under eye filler'])
    expect([(await read(reviewIds[4], 'th')).alt, (await read(reviewIds[4], 'en')).alt]).toEqual(['รีวิว Hifu 700 Line', 'Review: Hifu 700 Line'])

    const first = { en: await read(reviewIds[0], 'en'), cn: await read(reviewIds[0], 'cn') }
    expect(first.en.tags?.map((t) => t.text)).toEqual(['Under eye filler', 'Sunken cheek filler'])
    expect(first.cn.tags?.map((t) => t.text)).toEqual(['眼下玻尿酸', '脸颊凹陷玻尿酸'])
    expect(first.en.alt).toBe('Review: Under eye filler 3 CC + Sunken cheek filler 4 CC')
    expect(first.cn.alt).toBe('案例：眼下玻尿酸 3 CC + 脸颊凹陷玻尿酸 4 CC')

    const corrected = { th: await read(reviewIds[3], 'th'), en: await read(reviewIds[3], 'en') }
    expect(corrected.th.alt).toBe('รีวิว ฟิลเลอร์ใต้ตา 2 CC + Midface 2 CC')
    expect(corrected.th.tags?.map((t) => t.text)).toEqual(['ฟิลเลอร์ใต้ตา', 'Midface'])
    expect(corrected.en.tags?.map((t) => t.text)).toEqual(['Under eye filler', 'Midface'])
    expect(corrected.en.alt).toBe('Review: Under eye filler 2 CC + Midface 2 CC')

    const label = async (code: string, locale: 'th' | 'en' | 'cn') =>
      (await payload.findByID({ collection: 'review-categories', id: ids[code], locale, fallbackLocale: false })).label
    expect(await label('filler-undereye', 'en')).toBe('Under eye filler')
    expect(await label('filler-undereye', 'cn')).toBe('眼下玻尿酸')
    expect([await label('filler-sunkencheek', 'th'), await label('filler-sunkencheek', 'en')]).toEqual(['ฟิลเลอร์แก้มตอบ', 'Sunken cheek filler'])

    const pages = { th: await filterPage('th'), en: await filterPage('en'), cn: await filterPage('cn') }
    expect(pages.th.filterGroups?.[0].categories).toEqual([ids['filler-undereye'], ids['filler-cheek'], ids['filler-sunkencheek']])
    expect(pages.th.filterGroups?.map((g) => g.label)).toEqual([FILLER_GROUP, 'Hifu Ultraformer III'])
    expect(pages.en.filterGroups?.map((g) => g.label)).toEqual(['Filler Programs', 'Hifu Ultraformer III'])
    expect(pages.cn.filterGroups?.map((g) => g.label)).toEqual(['玻尿酸项目', '7D 聚拉提'])

    const settings = { en: await payload.findGlobal({ slug: 'site-settings', locale: 'en', fallbackLocale: false }), cn: await payload.findGlobal({ slug: 'site-settings', locale: 'cn', fallbackLocale: false }) }
    expect(settings.en.metaTitle).toBe(CONTENT_FIXES.settings.en.metaTitle)
    expect(settings.cn.metaTitle).toBe('自己的标题')
    expect(settings.cn.metaDescription).toBe(CONTENT_FIXES.settings.cn.metaDescription)
  })

  it('changes nothing when run again', async () => {
    const report = await applyContentFixes(payload, { fixes })
    expect(report.changes).toEqual([])
    expect(report.skipped).toEqual(SKIPPED())
    expect(formatFixSummary(report)).toContain('  ไม่มีอะไรต้องแก้ (ข้อมูลถูกต้องตามรายการแก้ไขแล้ว)')
  })
})
