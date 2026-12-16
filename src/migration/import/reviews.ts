import type { Payload } from 'payload'

import { APPEND_REVIEW } from '@/lib/reviewOrder'
import { LOCALES, type Locale } from '@/lib/urls'
import type { ReviewPage } from '@/payload-types'
import { categoryCode } from '../constants'
import type { LegacyReviews, LegacySite, SiteBook, SitePage } from '../legacy/types'
import type { Collector } from '../report'
import { imageOrSkip } from './books'
import { dbId, legacyUrlPath, pageKey, type PageIndex } from './links'
import type { MediaImporter } from './media'

type Run = { payload: Payload; media: MediaImporter; out: Collector; index: PageIndex }
type FilterGroupData = NonNullable<ReviewPage['filterGroups']>[number]

/**
 * A reviews page being imported. `base` is the Thai page (the first language the page has): it gives the categories,
 * the categories of each filter group and of each review, and the order of the reviews. `categories` holds the ids of
 * the book's categories by code; the reviews pages of a book share them.
 */
type Source = {
  book: SiteBook
  page: Extract<SitePage, { kind: 'reviews' }>
  bookId: number
  base: Locale
  content: LegacyReviews
  others: Locale[]
  categories: Map<string, number>
}

/**
 * For each book with a reviews page: its review categories, the reviews page with its filter groups, and the
 * reviews in the order of the Thai page; the page is registered in `index`. A class that only another language's
 * page has is ignored (`readLegacySite` reports it).
 */
export async function importReviews(payload: Payload, site: LegacySite, media: MediaImporter, out: Collector, index: PageIndex): Promise<void> {
  const run: Run = { payload, media, out, index }
  for (const book of site.books) {
    const categories = new Map<string, number>()
    for (const page of book.pages) {
      if (page.kind !== 'reviews') continue
      const [base, ...others] = page.locales
      const content = page.content[base]
      if (!content) throw new Error(`reviews page "${page.slug}" of book "${book.slug}" has no content`)
      const source: Source = { book, page, bookId: bookIdOf(index, book), base, content, others, categories }
      await importCategories(run, source)
      await importReviewPage(run, source)
      await importReviewItems(run, source)
    }
  }
}

function bookIdOf(index: PageIndex, book: SiteBook): number {
  const found = index.get(pageKey(book.slug, 'home', null))
  if (!found) throw new Error(`book "${book.slug}" must be imported before its reviews`)
  return dbId(found.id)
}

/** The label of the filter option with this code on a page, if the page has one. */
function optionLabel(content: LegacyReviews | undefined, code: string): string | undefined {
  for (const group of content?.groups ?? []) {
    for (const option of group.options) if (option.label && categoryCode(option.code) === code) return option.label
  }
  return undefined
}

/** Category ids for legacy codes, in order, each once. */
function categoryIds({ categories }: Source, legacyCodes: string[]): number[] {
  const ids = legacyCodes.map((code) => categories.get(categoryCode(code))).filter((id): id is number => id !== undefined)
  return [...new Set(ids)]
}

/**
 * The filter options in order, then the classes of the reviews that no option has. Each language takes the label of
 * the option with the same code on its own page; a class with no option is labelled with its code.
 */
async function importCategories({ payload }: Run, { page, bookId, base, content, others, categories }: Source): Promise<void> {
  const codes = new Set([
    ...content.groups.flatMap((group) => group.options.map((option) => categoryCode(option.code))),
    ...content.items.flatMap((item) => item.classes.map(categoryCode)),
  ])
  for (const code of codes) {
    if (categories.has(code)) continue
    const doc = await payload.create({
      collection: 'review-categories',
      locale: base,
      data: { book: bookId, code, label: optionLabel(content, code) ?? code },
      overrideAccess: true,
    })
    categories.set(code, doc.id)
    for (const locale of others) {
      const label = optionLabel(page.content[locale], code)
      if (label) await payload.update({ collection: 'review-categories', id: doc.id, locale, data: { label }, overrideAccess: true })
    }
  }
}

/**
 * The heading per language and the filter groups. The groups are a plain list whose label is per language: they are
 * created in Thai, read back for the ids of their rows, and each other language sends the same rows with those ids,
 * which keeps the labels already written. The groups of another language are matched by position.
 */
async function importReviewPage({ payload, index }: Run, source: Source): Promise<void> {
  const { book, page, bookId, base, content, others } = source
  const groups: FilterGroupData[] = content.groups.map((group) => ({
    label: group.label,
    twoColumn: group.twoColumn,
    categories: categoryIds(source, group.options.map((option) => option.code)),
  }))
  const doc = await payload.create({
    collection: 'review-pages',
    locale: base,
    data: { book: bookId, slug: page.slug, locales: page.locales, heading: content.heading, filterGroups: groups },
    overrideAccess: true,
  })
  const rows = (await payload.findByID({ collection: 'review-pages', id: doc.id, locale: base, depth: 0, overrideAccess: true })).filterGroups ?? []
  for (const locale of others) {
    const other = page.content[locale]
    if (!other) continue
    const filterGroups = rows.map((row, position) => ({ ...row, label: other.groups[position]?.label || null }))
    await payload.update({ collection: 'review-pages', id: doc.id, locale, data: { heading: other.heading, filterGroups }, overrideAccess: true })
  }
  index.set(pageKey(book.slug, 'reviews', page.slug), { relationTo: 'review-pages', id: doc.id })
}

/**
 * One review per item of the Thai page, created in its order (the display order); a commented-out item is hidden in
 * every language.
 * The card image is the Thai one; an item whose card image is missing is skipped before any of its popup images is
 * imported. Tags, alt text and popup image are per language; a missing popup image leaves that language without one.
 */
async function importReviewItems({ payload, media, out }: Run, source: Source): Promise<void> {
  const { book, page, bookId, base, content, others } = source
  for (const [position, item] of content.items.entries()) {
    const cardImage = await imageOrSkip(item.cardImage, 'review', legacyUrlPath(book, base, 'reviews', page.slug), media, out)
    if (cardImage === null) continue

    const popups = new Map<Locale, number>()
    for (const locale of page.locales) {
      const localeItem = page.content[locale]?.items[position]
      if (!localeItem) continue
      const popup = await imageOrSkip(localeItem.popupImage, 'popup-image', legacyUrlPath(book, locale, 'reviews', page.slug), media, out)
      if (popup !== null) popups.set(locale, popup)
    }

    const basePopup = popups.get(base)
    const doc = await payload.create({
      collection: 'reviews',
      locale: base,
      data: {
        book: bookId,
        // The legacy pages hide a review in every language at once (by commenting out its Thai item).
        showIn: item.visible ? [...LOCALES] : [],
        categories: categoryIds(source, item.classes),
        tags: tagsOf(item.tags),
        cardImage,
        alt: item.alt,
        ...(basePopup !== undefined ? { popupImage: basePopup } : {}),
      },
      // Created in display order: append, do not put each one on top.
      context: { [APPEND_REVIEW]: true },
      overrideAccess: true,
    })
    for (const locale of others) {
      const other = page.content[locale]?.items[position]
      if (!other) continue
      const popupImage = popups.get(locale)
      await payload.update({
        collection: 'reviews',
        id: doc.id,
        locale,
        data: { tags: tagsOf(other.tags), alt: other.alt, ...(popupImage !== undefined ? { popupImage } : {}) },
        overrideAccess: true,
      })
    }
  }
}

function tagsOf(tags: string[]): Array<{ text: string }> {
  return tags.filter((text) => text !== '').map((text) => ({ text }))
}
