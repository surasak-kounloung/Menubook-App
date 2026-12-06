import type { CollectionSlug, Payload } from 'payload'

import { bookHomePath, loadSiteIndex, pagePath, type PageCollection, type PageEntry, type SiteIndex } from '@/public/siteIndex'

import { toId } from './ids'
import { DEFAULT_LOCALE, LOCALES, type Locale } from './urls'

const PAGE_COLLECTIONS: readonly PageCollection[] = ['slide-pages', 'review-pages', 'position-pages', 'form-pages']

const isPageCollection = (slug: string): slug is PageCollection => (PAGE_COLLECTIONS as readonly string[]).includes(slug)
const asLocale = (locale: string): Locale => LOCALES.find((code) => code === locale) ?? DEFAULT_LOCALE

/** A page in the language asked for when it is open in it, otherwise in its first open language. */
function pageInOpenLanguage(index: SiteIndex, page: PageEntry, locale: Locale): string | null {
  const open = page.locales.includes(locale) ? locale : LOCALES.find((code) => page.locales.includes(code))
  return open ? pagePath(index, { relationTo: page.collection, id: page.id }, open) : null
}

/** The first review page (the earliest created) of a book, if it has one. */
async function firstReviewPage(payload: Payload, index: SiteIndex, bookId: string): Promise<PageEntry | null> {
  const { docs } = await payload.find({
    collection: 'review-pages',
    where: { book: { equals: bookId } },
    sort: 'createdAt',
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const id = docs[0] ? String(docs[0].id) : null
  return index.pages.find((page) => page.collection === 'review-pages' && page.id === id) ?? null
}

/**
 * The public path the back office's "ดูหน้าเว็บ" link opens for a saved document, in the language being edited
 * (an unknown language counts as Thai): a book opens its home page; a page opens itself, in its first open language
 * when it is not open in this one; a review or a review category opens the review page of its book; the site settings open `/`.
 * Null when there is no such page. `doc` is the document as the back office holds it: only its `id` and `book` are read,
 * everything else comes from the database, so the link always follows the saved URL.
 */
export async function previewPath(payload: Payload, collection: CollectionSlug | 'site-settings', doc: object, locale: string): Promise<string | null> {
  const lang = asLocale(locale)
  const index = await loadSiteIndex(payload)
  const { id, book } = doc as { id?: unknown; book?: unknown }

  if (collection === 'site-settings') {
    const root = index.books.find((candidate) => candidate.isRoot)
    return root ? bookHomePath(index, root.id, lang) : null
  }
  if (collection === 'books') {
    const bookId = toId(id)
    return bookId === undefined ? null : bookHomePath(index, String(bookId), lang)
  }
  if (collection === 'reviews' || collection === 'review-categories') {
    const bookId = toId(book)
    const page = bookId === undefined ? null : await firstReviewPage(payload, index, String(bookId))
    return page ? pageInOpenLanguage(index, page, lang) : null
  }
  if (isPageCollection(collection)) {
    const pageId = toId(id)
    const page = pageId === undefined ? null : index.pages.find((candidate) => candidate.collection === collection && candidate.id === String(pageId))
    return page ? pageInOpenLanguage(index, page, lang) : null
  }
  return null
}
