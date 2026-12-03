import type { CollectionSlug } from 'payload'

import { buildPath, type Locale } from '@/lib/urls'
import type { Book } from '@/payload-types'
import { classifyLegacyPath } from '../legacy/paths'
import type { LegacyLink, LegacyPageKind, LegacySite, SiteBook } from '../legacy/types'

/** The documents created so far, by `pageKey`. One document serves every language of a page. */
export type PageIndex = Map<string, { relationTo: CollectionSlug; id: number | string }>

export function pageKey(bookSlug: string, kind: LegacyPageKind, slug: string | null): string {
  return `${bookSlug}/${kind}/${slug ?? ''}`
}

export type NewLink =
  | { type: 'internal'; page: { relationTo: CollectionSlug; value: number | string }; newTab: boolean }
  | { type: 'external'; url: string; newTab: boolean }

/** Kinds of page that sit directly under a book (`/{book}/{slug}/`) and share one slug space there. */
const TOP_LEVEL_KINDS = ['slides', 'reviews', 'form'] as const

/**
 * An http(s) href becomes an external link. An absolute path is read as the location of a legacy
 * page and looked up in `index`; its language does not matter. Any other href, or a page that has
 * not been imported, gives null.
 */
export function toNewLink(link: LegacyLink, site: LegacySite, index: PageIndex): NewLink | null {
  const { href, newTab } = link
  // The rule of `isHttpUrl`, which the link validation uses; as a type guard it would narrow `href` to `never` below.
  if (/^https?:\/\//.test(href)) return { type: 'external', url: href, newTab }
  if (!href.startsWith('/') || href.startsWith('//')) return null
  const bookDirs = site.books.flatMap((book) => (book.dir === null ? [] : [book.dir]))
  const ref = classifyLegacyPath(`${href.slice(1)}${href.endsWith('/') ? '' : '/'}index.html`, bookDirs)
  const book = site.books.find((b) => b.dir === ref.bookDir)
  const target = book && findPage(index, book.slug, ref.pagePath)
  return target ? { type: 'internal', page: { relationTo: target.relationTo, value: target.id }, newTab } : null
}

function findPage(index: PageIndex, bookSlug: string, pagePath: string[]) {
  if (pagePath.length === 0) return index.get(pageKey(bookSlug, 'home', null))
  if (pagePath.length === 2 && pagePath[0] === 'position') return index.get(pageKey(bookSlug, 'position', pagePath[1]))
  if (pagePath.length !== 1) return undefined
  for (const kind of TOP_LEVEL_KINDS) {
    const found = index.get(pageKey(bookSlug, kind, pagePath[0]))
    if (found) return found
  }
  return undefined
}

/** The link group as Payload's generated types describe it. */
export type LinkData = NonNullable<NonNullable<Book['nav']>[number]['link']>

export function toLinkData(link: NewLink): LinkData {
  if (link.type === 'external') return link
  const page = { relationTo: link.page.relationTo, value: dbId(link.page.value) }
  return { ...link, page: page as LinkData['page'] }
}

/** Ids of this database are numbers (Payload's generated types); the importers carry them as `number | string`. */
export function dbId(id: number | string): number {
  if (typeof id !== 'number') throw new Error(`expected a numeric document id, got "${id}"`)
  return id
}

/** URL path of a page of `book` on the legacy site, which the app's URL scheme keeps. */
export function legacyUrlPath(book: SiteBook, locale: Locale, kind: LegacyPageKind, slug: string | null): string {
  return buildPath({ bookSlug: book.slug, isRootBook: book.isRoot, locale, type: kind, slug: slug ?? undefined })
}
