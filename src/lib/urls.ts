import { ADMIN_ROUTE } from './adminRoute'

export const LOCALES = ['th', 'en', 'cn'] as const
export type Locale = (typeof LOCALES)[number]
export const DEFAULT_LOCALE: Locale = 'th'
// `admin`, the back office's old address, stays reserved: links to it must never open a book.
// `position` too: a book called `position` would make `/position/{slug}/` ambiguous with the root book's position pages.
export const RESERVED_BOOK_SLUGS = [ADMIN_ROUTE.slice(1), 'admin', 'api', 'media', 'assets', 'en', 'cn', '_next', 'position'] as const
export const RESERVED_PAGE_SLUGS = ['en', 'cn', 'position'] as const
export const SLUG_PATTERN = /^[a-z0-9-]+$/

export type PageType = 'home' | 'slides' | 'reviews' | 'position' | 'form'
export type PageRef = {
  bookSlug: string
  isRootBook: boolean
  locale: Locale
  type: PageType
  slug?: string
}

export function buildPath(ref: PageRef): string {
  const segments: string[] = []
  if (!ref.isRootBook) segments.push(ref.bookSlug)
  if (ref.locale !== DEFAULT_LOCALE) segments.push(ref.locale)
  if (ref.type !== 'home') {
    if (!ref.slug) throw new Error(`slug is required for page type "${ref.type}"`)
    if (ref.type === 'position') segments.push('position')
    segments.push(ref.slug)
  }
  return segments.length ? `/${segments.join('/')}/` : '/'
}

export type ParsedPath = { bookSlug: string | null; locale: Locale; pagePath: string[] }

export function parsePath(segments: string[], nonRootBookSlugs: string[]): ParsedPath {
  let rest = segments
  let bookSlug: string | null = null
  if (rest.length > 0 && nonRootBookSlugs.includes(rest[0])) {
    bookSlug = rest[0]
    rest = rest.slice(1)
  }
  let locale: Locale = DEFAULT_LOCALE
  if (rest.length > 0 && (rest[0] === 'en' || rest[0] === 'cn')) {
    locale = rest[0]
    rest = rest.slice(1)
  }
  return { bookSlug, locale, pagePath: rest }
}

/** The home of the book and the language that a path starts with: where a missing page leads back to. */
export function homePathOf(segments: string[], nonRootBookSlugs: string[]): string {
  const { bookSlug, locale } = parsePath(segments, nonRootBookSlugs)
  return buildPath({ bookSlug: bookSlug ?? '', isRootBook: bookSlug === null, locale, type: 'home' })
}

/** True for an absolute http(s) URL; rejects `javascript:`, `data:`, relative paths and the like. */
export function isHttpUrl(value: unknown): value is string {
  return typeof value === 'string' && /^https?:\/\//.test(value)
}

export function htmlLang(locale: Locale): 'th' | 'en' | 'zh' {
  return locale === 'cn' ? 'zh' : locale
}
