import type { Payload } from 'payload'

import { toId } from '@/lib/ids'
import { buildPath, isHttpUrl, type Locale, type PageType } from '@/lib/urls'

import type { LinkView } from './types'

export type PageCollection = 'slide-pages' | 'review-pages' | 'position-pages' | 'form-pages'
export type BookEntry = { id: string; slug: string; isRoot: boolean }
export type PageEntry = { collection: PageCollection; id: string; bookId: string; slug: string; locales: Locale[] }
export type SiteIndex = { books: BookEntry[]; pages: PageEntry[] }
export type LinkValue = {
  type?: 'internal' | 'external' | null
  page?: { relationTo: string; value: unknown } | null
  url?: string | null
  newTab?: boolean | null
}

const PAGE_TYPES: Record<PageCollection, PageType> = {
  'slide-pages': 'slides',
  'review-pages': 'reviews',
  'position-pages': 'position',
  'form-pages': 'form',
}
const PAGE_COLLECTIONS = Object.keys(PAGE_TYPES) as PageCollection[]

export async function loadBooks(payload: Payload): Promise<BookEntry[]> {
  const { docs } = await payload.find({
    collection: 'books',
    depth: 0,
    pagination: false,
    overrideAccess: true,
    select: { slug: true, isRoot: true },
  })
  return docs.map((book) => ({ id: String(book.id), slug: book.slug, isRoot: book.isRoot === true }))
}

/** Every book and page with just what a link needs: where it lives and in which languages it is open. */
export async function loadSiteIndex(payload: Payload): Promise<SiteIndex> {
  const books = await loadBooks(payload)

  const pages: PageEntry[] = []
  for (const collection of PAGE_COLLECTIONS) {
    const { docs } = await payload.find({
      collection,
      depth: 0,
      pagination: false,
      overrideAccess: true,
      select: { book: true, slug: true, locales: true },
    })
    for (const doc of docs) {
      pages.push({ collection, id: String(doc.id), bookId: String(toId(doc.book)), slug: doc.slug, locales: doc.locales })
    }
  }
  return { books, pages }
}

export function bookHomePath(index: SiteIndex, bookId: string, locale: Locale): string | null {
  const book = index.books.find((candidate) => candidate.id === bookId)
  return book ? buildPath({ bookSlug: book.slug, isRootBook: book.isRoot, locale, type: 'home' }) : null
}

/** The URL of a page in a language; a page that is not open in that language leads to the home of its book. */
export function pagePath(index: SiteIndex, target: { relationTo: string; id: string }, locale: Locale): string | null {
  if (target.relationTo === 'books') return bookHomePath(index, target.id, locale)
  const page = index.pages.find((candidate) => candidate.collection === target.relationTo && candidate.id === target.id)
  if (!page) return null
  if (!page.locales.includes(locale)) return bookHomePath(index, page.bookId, locale)
  const book = index.books.find((candidate) => candidate.id === page.bookId)
  if (!book) return null
  return buildPath({ bookSlug: book.slug, isRootBook: book.isRoot, locale, type: PAGE_TYPES[page.collection], slug: page.slug })
}

/** A link of the back office as an href; null when it leads nowhere, so the caller leaves the item out. */
export function linkView(index: SiteIndex, link: LinkValue | null | undefined, locale: Locale): LinkView | null {
  if (!link) return null
  const newTab = link.newTab === true
  if (link.type === 'external') return isHttpUrl(link.url) ? { href: link.url, newTab } : null
  if (!link.page) return null
  const id = toId(link.page.value)
  if (id === undefined) return null
  const href = pagePath(index, { relationTo: link.page.relationTo, id: String(id) }, locale)
  return href === null ? null : { href, newTab }
}
