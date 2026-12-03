import type { Payload } from 'payload'

import type { Book, FormPage, PositionPage, ReviewPage, SlidePage } from '@/payload-types'

import { parsePath, SLUG_PATTERN, type Locale } from './urls'

type PageCollection = 'slide-pages' | 'review-pages' | 'position-pages' | 'form-pages'

export type ResolvedPage =
  | { type: 'home'; book: Book; locale: Locale }
  | { type: 'slides'; book: Book; locale: Locale; doc: SlidePage }
  | { type: 'reviews'; book: Book; locale: Locale; doc: ReviewPage }
  | { type: 'position'; book: Book; locale: Locale; doc: PositionPage }
  | { type: 'form'; book: Book; locale: Locale; doc: FormPage }

/**
 * Finds the page for a public URL path (already split into segments).
 * Reads with the Local API and overrideAccess: the public site is the server-side reader of staff-only content.
 */
export async function resolvePage(payload: Payload, segments: string[]): Promise<ResolvedPage | null> {
  const { docs: books } = await payload.find({
    collection: 'books',
    limit: 1000,
    pagination: false,
    depth: 0,
    overrideAccess: true,
  })
  const root = books.find((book) => book.isRoot)
  if (!root) return null

  const nonRoot = books.filter((book) => !book.isRoot)
  const { bookSlug, locale, pagePath } = parsePath(
    segments,
    nonRoot.map((book) => book.slug),
  )
  // Only `/`, `/{slug}/` and `/position/{slug}/` can name a page: anything else (a NUL, `favicon.ico`, a probe) never reaches the database.
  const slugs = pagePath.length === 2 && pagePath[0] === 'position' ? pagePath.slice(1) : pagePath
  if (slugs.length > 1 || !slugs.every((slug) => SLUG_PATTERN.test(slug))) return null

  const listed = bookSlug === null ? root : nonRoot.find((candidate) => candidate.slug === bookSlug)
  if (!listed) return null
  // The list above only serves routing; the page gets the book read in the path's language with relations populated.
  const book = await payload.findByID({ collection: 'books', id: listed.id, locale, depth: 2, overrideAccess: true })

  if (pagePath.length === 0) return { type: 'home', book, locale }

  const find = async <C extends PageCollection>(collection: C, slug: string) => {
    const { docs } = await payload.find({
      collection,
      where: { and: [{ book: { equals: book.id } }, { slug: { equals: slug } }] },
      locale,
      depth: 2,
      limit: 1,
      overrideAccess: true,
    })
    return docs[0] ?? null
  }

  if (pagePath.length === 2 && pagePath[0] === 'position') {
    const doc = await find('position-pages', pagePath[1])
    return doc && doc.locales.includes(locale) ? { type: 'position', book, locale, doc } : null
  }

  if (pagePath.length === 1) {
    // The slug rules guarantee at most one of these collections holds the slug in a book.
    const [slug] = pagePath
    const slide = await find('slide-pages', slug)
    if (slide) return slide.locales.includes(locale) ? { type: 'slides', book, locale, doc: slide } : null
    const review = await find('review-pages', slug)
    if (review) return review.locales.includes(locale) ? { type: 'reviews', book, locale, doc: review } : null
    const form = await find('form-pages', slug)
    if (form) return form.locales.includes(locale) ? { type: 'form', book, locale, doc: form } : null
  }
  return null
}
