import type { Payload } from 'payload'

import type { Book, Review, ReviewPage } from '@/payload-types'
import { CONTENT_FIXES, type BookFixes, type ContentFixes, type ReviewFix } from './contentFixes'
import { FIX_LOCALES, translateAlt, type FixLocale } from './translate'

export type FixKind = 'settings' | 'category' | 'filter' | 'review'
export type FixChange = { kind: FixKind; text: string }
/** What was corrected (or, in a dry run, would be), and what could not be because the data was not as expected. */
export type FixReport = { dryRun: boolean; changes: FixChange[]; skipped: string[] }

type Locale = 'th' | FixLocale
type Category = { id: number; code: string }
type FilterGroup = NonNullable<ReviewPage['filterGroups']>[number]

const KIND_LABELS: Array<[FixKind, string]> = [
  ['settings', 'ตั้งค่าเว็บไซต์'],
  ['category', 'หมวดรีวิว'],
  ['filter', 'ตัวกรองของหน้ารีวิว'],
  ['review', 'รีวิว'],
]

class Run {
  readonly changes: FixChange[] = []
  readonly skipped: string[] = []
  constructor(
    readonly payload: Payload,
    readonly fixes: ContentFixes,
    readonly dryRun: boolean,
  ) {}
  change(kind: FixKind, text: string): void {
    this.changes.push({ kind, text })
  }
  skip(text: string): void {
    this.skipped.push(text)
  }
}

/**
 * Corrects what the legacy site got wrong (see `CONTENT_FIXES`): the default title of the site in English and Chinese,
 * the labels and filter of the review categories, and the categories, tags and alt texts of the reviews. Every other
 * language follows the Thai text. Writes nothing in a dry run; running it again changes nothing.
 */
export async function applyContentFixes(payload: Payload, opts: { dryRun?: boolean; fixes?: ContentFixes } = {}): Promise<FixReport> {
  const run = new Run(payload, opts.fixes ?? CONTENT_FIXES, opts.dryRun ?? false)
  await fixSettings(run)
  const books = (await payload.find({ collection: 'books', depth: 0, pagination: false, overrideAccess: true })).docs
  for (const slug of Object.keys(run.fixes.books)) {
    if (!books.some((book) => book.slug === slug)) run.skip(`ไม่พบสมุด "${slug}" จึงไม่ได้แก้รีวิวของสมุดนี้`)
  }
  for (const book of books) {
    const bookFixes: BookFixes = run.fixes.books[book.slug] ?? { reviews: [], addToFilter: [], removeUnused: [] }
    const categories = await fixCategories(run, book)
    const filterCategories = await fixFilterGroups(run, book, categories, bookFixes)
    const reviewCategories = await fixReviews(run, book, categories, bookFixes)
    await removeUnused(run, book, categories, bookFixes, [...filterCategories, ...reviewCategories])
  }
  return { dryRun: run.dryRun, changes: run.changes, skipped: run.skipped }
}

async function fixSettings(run: Run): Promise<void> {
  for (const locale of FIX_LOCALES) {
    const doc = await run.payload.findGlobal({ slug: 'site-settings', locale, fallbackLocale: false, depth: 0, overrideAccess: true })
    const want = run.fixes.settings[locale]
    const data: { metaTitle?: string; metaDescription?: string } = {}
    if (!doc.metaTitle) data.metaTitle = want.metaTitle
    if (!doc.metaDescription) data.metaDescription = want.metaDescription
    if (Object.keys(data).length === 0) continue
    if (data.metaTitle) run.change('settings', `ตั้งค่าเว็บไซต์ [${locale}] title เริ่มต้น: (ว่าง) → "${data.metaTitle}"`)
    if (data.metaDescription) run.change('settings', `ตั้งค่าเว็บไซต์ [${locale}] description เริ่มต้น: (ว่าง) → "${data.metaDescription}"`)
    if (!run.dryRun) await run.payload.updateGlobal({ slug: 'site-settings', locale, data, overrideAccess: true })
  }
}

/** The categories of the book in each language, as stored (no fallback to Thai). */
async function findPerLocale<C extends 'review-categories' | 'review-pages' | 'reviews'>(run: Run, collection: C, book: Book) {
  const read = (locale: Locale) =>
    run.payload.find({
      collection,
      where: { book: { equals: book.id } },
      sort: collection === 'reviews' ? '_order' : 'id',
      locale,
      fallbackLocale: false,
      depth: 0,
      pagination: false,
      overrideAccess: true,
    })
  const th = await read('th')
  const en = await read('en')
  const cn = await read('cn')
  const byId = (docs: typeof en.docs) => new Map(docs.map((doc) => [doc.id, doc]))
  return { th: th.docs, other: { en: byId(en.docs), cn: byId(cn.docs) } }
}

/** Thai labels renamed, then every other language takes the label of the Thai one. Returns the categories by code. */
async function fixCategories(run: Run, book: Book): Promise<Map<string, Category>> {
  const { th, other } = await findPerLocale(run, 'review-categories', book)
  const byCode = new Map<string, Category>()
  for (const doc of th) {
    byCode.set(doc.code, { id: doc.id, code: doc.code })
    const where = `หมวด ${doc.code} (สมุด ${book.slug})`
    const renamed = run.fixes.thLabelRenames[doc.label]
    if (renamed !== undefined) {
      run.change('category', `${where} [th]: "${doc.label}" → "${renamed}"`)
      if (!run.dryRun) await run.payload.update({ collection: 'review-categories', id: doc.id, locale: 'th', data: { label: renamed }, overrideAccess: true })
    }
    const term = run.fixes.terms[renamed ?? doc.label]
    if (!term) continue
    for (const locale of FIX_LOCALES) {
      const current = other[locale].get(doc.id)?.label ?? ''
      if (current === term[locale]) continue
      run.change('category', `${where} [${locale}]: "${current}" → "${term[locale]}"`)
      if (!run.dryRun) await run.payload.update({ collection: 'review-categories', id: doc.id, locale, data: { label: term[locale] }, overrideAccess: true })
    }
  }
  return byCode
}

const idsOf = (values: FilterGroup['categories'] | Review['categories']): number[] =>
  (values ?? []).map((value) => (typeof value === 'number' ? value : value.id))

/**
 * Adds the categories `addToFilter` names, then gives every other language the heading of the Thai group. The rows
 * are sent with their ids, which keeps the headings of the other languages. Returns the categories the filter shows.
 */
async function fixFilterGroups(run: Run, book: Book, categories: Map<string, Category>, bookFixes: BookFixes): Promise<number[]> {
  const { th, other } = await findPerLocale(run, 'review-pages', book)
  const shown: number[] = []
  for (const page of th) {
    const where = `หน้ารีวิว ${book.slug}/${page.slug}`
    const rows = page.filterGroups ?? []
    const groupCategories = rows.map((row) => idsOf(row.categories))
    for (const { code, after } of bookFixes.addToFilter) {
      const added = categories.get(code)
      const anchor = categories.get(after)
      const at = anchor ? groupCategories.findIndex((ids) => ids.includes(anchor.id)) : -1
      if (!added || !anchor || at === -1) {
        run.skip(`${where}: เพิ่มหมวด ${code} ในตัวกรองไม่ได้ เพราะไม่พบหมวด ${!added ? code : after}${added && anchor ? ' ในตัวกรอง' : ''}`)
        continue
      }
      if (groupCategories.some((ids) => ids.includes(added.id))) continue
      const ids = groupCategories[at]
      ids.splice(ids.indexOf(anchor.id) + 1, 0, added.id)
      run.change('filter', `${where} กลุ่ม "${rows[at].label ?? ''}": เพิ่มหมวด ${code} ต่อจาก ${after}`)
    }
    const categoriesChanged = rows.some((row, i) => idsOf(row.categories).join() !== groupCategories[i].join())
    const rowsWith = (label: (row: FilterGroup, i: number) => string | null | undefined) =>
      rows.map((row, i) => ({ id: row.id, twoColumn: row.twoColumn, categories: groupCategories[i], label: label(row, i) ?? null }))
    if (categoriesChanged && !run.dryRun) {
      await run.payload.update({ collection: 'review-pages', id: page.id, locale: 'th', data: { filterGroups: rowsWith((row) => row.label) }, overrideAccess: true })
    }
    for (const locale of FIX_LOCALES) {
      const current = other[locale].get(page.id)?.filterGroups ?? []
      const labels = rows.map((row, i) => run.fixes.groupTerms[row.label ?? '']?.[locale] ?? current[i]?.label ?? null)
      let changed = false
      rows.forEach((row, i) => {
        if ((current[i]?.label ?? null) === labels[i]) return
        changed = true
        run.change('filter', `${where} กลุ่ม "${row.label ?? ''}" [${locale}]: "${current[i]?.label ?? ''}" → "${labels[i] ?? ''}"`)
      })
      if (changed && !run.dryRun) {
        await run.payload.update({ collection: 'review-pages', id: page.id, locale, data: { filterGroups: rowsWith((_row, i) => labels[i]) }, overrideAccess: true })
      }
    }
    shown.push(...groupCategories.flat())
  }
  return shown
}

/** A media file name without the hash the upload put in it (see `hashedFilename`): the name the file had before. */
export function originalFilename(filename: string): string {
  return filename.replace(/-[0-9a-f]{8}(?=(?:\.[^.]*)?$)/, '')
}

const idOf = (value: number | { id: number } | null | undefined): number | undefined =>
  value === null || value === undefined ? undefined : typeof value === 'number' ? value : value.id

/**
 * Which review each fix is for: the one whose card picture had that file name, provided it still has the Thai alt
 * text the fix expects (or its corrected one). Anything else is left alone and reported.
 */
async function locateFixes(run: Run, book: Book, reviews: Review[], fixes: ReviewFix[]): Promise<Map<number, ReviewFix>> {
  const found = new Map<number, ReviewFix>()
  if (fixes.length === 0) return found
  const mediaIds = [...new Set(reviews.flatMap((review) => idOf(review.cardImage) ?? []))]
  const media =
    mediaIds.length === 0
      ? []
      : (await run.payload.find({ collection: 'media', where: { id: { in: mediaIds } }, depth: 0, pagination: false, overrideAccess: true })).docs
  const cardOf = new Map(media.map((doc) => [doc.id, originalFilename(doc.filename ?? '')]))
  for (const fix of fixes) {
    const where = `รีวิวที่รูปการ์ดชื่อ ${fix.card} (สมุด ${book.slug})`
    const matches = reviews.filter((review) => cardOf.get(idOf(review.cardImage) ?? -1) === fix.card)
    const review = matches[0]
    if (!review) {
      run.skip(`ไม่พบ${where} จึงไม่ได้แก้รีวิวนี้`)
    } else if (matches.length > 1) {
      run.skip(`พบ${where} ${matches.length} รายการ (ID ${matches.map((r) => r.id).join(', ')}) ไม่รู้ว่าเป็นรายการไหน จึงไม่ได้แก้`)
    } else if (review.alt !== fix.alt && review.alt !== fix.newAlt) {
      run.skip(`${where} คือรีวิว ID ${review.id} แต่ alt เป็น "${review.alt ?? ''}" ไม่ใช่ "${fix.alt}" ตามที่คาดไว้ จึงไม่ได้แก้รีวิวนี้`)
    } else if (found.has(review.id)) {
      run.skip(`รีวิว ID ${review.id} ถูกระบุให้แก้ซ้ำสองครั้ง ใช้เฉพาะครั้งแรก`)
    } else {
      found.set(review.id, fix)
    }
  }
  return found
}

/**
 * The listed reviews get their categories, Thai tags and alt text; Thai tags are renamed; then every other language takes
 * the tags and alt text of the Thai ones, when the dictionary has every part. Returns the categories the reviews use.
 */
async function fixReviews(run: Run, book: Book, categories: Map<string, Category>, bookFixes: BookFixes): Promise<number[]> {
  const { th, other } = await findPerLocale(run, 'reviews', book)
  const codeOf = new Map([...categories.values()].map((category) => [category.id, category.code]))
  const located = await locateFixes(run, book, th, bookFixes.reviews)
  const used: number[] = []
  for (const review of th) {
    const where = `รีวิว ID ${review.id} (สมุด ${book.slug})`
    const fix = located.get(review.id)
    const data: { categories?: number[]; alt?: string; tags?: Array<{ text: string }> } = {}

    let finalCategories = idsOf(review.categories)
    if (fix?.categories) {
      const missing = fix.categories.filter((code) => !categories.has(code))
      if (missing.length > 0) {
        run.skip(`${where}: ไม่ได้แก้หมวด เพราะไม่พบหมวด ${missing.join(', ')}`)
      } else {
        const ids = fix.categories.map((code) => categories.get(code)!.id)
        if (ids.join() !== finalCategories.join()) {
          const names = (list: number[]) => list.map((id) => codeOf.get(id) ?? `#${id}`).join(', ') || '(ไม่มี)'
          run.change('review', `${where} หมวด: ${names(finalCategories)} → ${names(ids)}`)
          data.categories = ids
          finalCategories = ids
        }
      }
    }
    used.push(...finalCategories)

    const alt = fix?.newAlt ?? review.alt ?? ''
    if (alt !== (review.alt ?? '')) {
      run.change('review', `${where} [th] alt: "${review.alt ?? ''}" → "${alt}"`)
      data.alt = alt
    }
    const currentTags = (review.tags ?? []).map((tag) => tag.text)
    const tags = (fix?.tags ?? currentTags).map((text) => run.fixes.thTagRenames[text] ?? text)
    if (tags.join('|') !== currentTags.join('|')) {
      run.change('review', `${where} [th] ป้าย: ${currentTags.join(', ')} → ${tags.join(', ')}`)
      data.tags = tags.map((text) => ({ text }))
    }
    if (Object.keys(data).length > 0 && !run.dryRun) {
      await run.payload.update({ collection: 'reviews', id: review.id, locale: 'th', data, overrideAccess: true })
    }

    const unknownTags = tags.filter((text) => !run.fixes.terms[text])
    if (unknownTags.length > 0) run.skip(`${where}: ไม่ได้แปลป้าย เพราะพจนานุกรมไม่มี "${unknownTags.join('", "')}"`)
    const altKnown = alt === '' || translateAlt(alt, 'en', run.fixes.alt) !== null
    if (!altKnown) run.skip(`${where}: ไม่ได้แปล alt เพราะพจนานุกรมไม่มีบางส่วนของ "${alt}"`)
    for (const locale of FIX_LOCALES) {
      const doc = other[locale].get(review.id)
      const localeData: { alt?: string; tags?: Array<{ text: string }> } = {}
      if (unknownTags.length === 0) {
        const want = tags.map((text) => run.fixes.terms[text][locale])
        const current = (doc?.tags ?? []).map((tag) => tag.text)
        if (want.join('|') !== current.join('|')) {
          run.change('review', `${where} [${locale}] ป้าย: ${current.join(', ') || '(ไม่มี)'} → ${want.join(', ') || '(ไม่มี)'}`)
          localeData.tags = want.map((text) => ({ text }))
        }
      }
      const wantAlt = alt === '' ? null : translateAlt(alt, locale, run.fixes.alt)
      if (wantAlt !== null && wantAlt !== (doc?.alt ?? '')) {
        run.change('review', `${where} [${locale}] alt: "${doc?.alt ?? ''}" → "${wantAlt}"`)
        localeData.alt = wantAlt
      }
      if (Object.keys(localeData).length > 0 && !run.dryRun) {
        await run.payload.update({ collection: 'reviews', id: review.id, locale, data: localeData, overrideAccess: true })
      }
    }
  }
  return used
}

/** Deletes the listed categories that neither a review nor the filter uses once the fixes are in. */
async function removeUnused(run: Run, book: Book, categories: Map<string, Category>, bookFixes: BookFixes, inUse: number[]): Promise<void> {
  for (const code of bookFixes.removeUnused) {
    const category = categories.get(code)
    if (!category) continue
    if (inUse.includes(category.id)) {
      run.skip(`หมวด ${code} (สมุด ${book.slug}) ยังมีรีวิวหรือตัวกรองใช้อยู่ จึงไม่ได้ลบ`)
      continue
    }
    run.change('category', `ลบหมวด ${code} (สมุด ${book.slug}) ที่ไม่มีรีวิวใช้แล้ว`)
    if (!run.dryRun) await run.payload.delete({ collection: 'review-categories', id: category.id, overrideAccess: true })
  }
}

/** A short Thai summary: how many corrections of each kind, and every one that could not be made. */
export function formatFixSummary(report: FixReport): string[] {
  const lines = [report.dryRun ? 'แก้ข้อมูลที่ผิดจากเว็บเดิม (ทดลองรัน ยังไม่ได้เขียนฐานข้อมูล):' : 'แก้ข้อมูลที่ผิดจากเว็บเดิม:']
  if (report.changes.length === 0) lines.push('  ไม่มีอะไรต้องแก้ (ข้อมูลถูกต้องตามรายการแก้ไขแล้ว)')
  for (const [kind, label] of KIND_LABELS) {
    const count = report.changes.filter((change) => change.kind === kind).length
    if (count > 0) lines.push(`  ${label}: ${count} รายการ`)
  }
  if (report.skipped.length === 0) lines.push('  แก้ได้ครบทุกรายการ')
  else lines.push(`  แก้ไม่ได้: ${report.skipped.length} รายการ`, ...report.skipped.map((text) => `    - ${text}`))
  return lines
}

/** Every correction, one per line. */
export function formatFixDetails(report: FixReport): string[] {
  return report.changes.map((change) => change.text)
}
