import type { Locale } from '@/lib/urls'

export type LegacyPageKind = 'home' | 'slides' | 'reviews' | 'position' | 'form'
export type HomeLayout = 'main' | 'coolyag' | 'picolaser'
export type LegacyLink = { href: string; newTab: boolean }
export type LegacyNavItem = { label: string; link: LegacyLink }
/** Image values are the raw `src`/`href` as written in the page, not resolved. */
export type LegacyHead = {
  title: string
  description: string
  canonical: string | null
  ogImage: string | null
  favicon: string | null
  logo: string | null
}
/** `relFile` is the POSIX path of the `index.html` from the legacy root; `urlPath` starts and ends with `/`. */
export type LegacyPageRef = { relFile: string; urlPath: string; bookDir: string | null; locale: Locale; pagePath: string[] }

export type LegacyMenuButton = { image: string; link: LegacyLink; label: string | null; labelAccent: string | null }
export type LegacyHome = { layout: HomeLayout; banners: string[]; background: string | null; menuButtons: LegacyMenuButton[] }
/** A slide in file order; `visible` is false when the legacy page has it commented out. */
export type LegacySlide = { image: string; visible: boolean; hotspots: Array<{ name: string; href: string }> }
export type LegacyPosition = { image: string; backLabel: string }
export type LegacyFormField = { label: string; entryName: string; type: 'text' | 'select'; options: string[] }
export type LegacyForm = {
  heading: string
  actionUrl: string
  fields: LegacyFormField[]
  submitLabel: string
  successMessage: string
  errorMessage: string
}
/** Pixels, on the desktop layout. */
export type HotspotBox = { x: number; y: number; width: number; height: number }

/** A review card in file order; `visible` is false when the legacy page has it commented out. `classes` link it to filter option codes. */
export type LegacyReviewItem = {
  classes: string[]
  cardImage: string
  alt: string
  tags: string[]
  popupImage: string
  visible: boolean
}
export type LegacyFilterGroup = { label: string; twoColumn: boolean; options: Array<{ code: string; label: string }> }
export type LegacyReviews = {
  heading: string
  clearLabel: string
  submitLabel: string
  groups: LegacyFilterGroup[]
  items: LegacyReviewItem[]
}

export type Localized<T> = Partial<Record<Locale, T>>
export type SitePage =
  | { kind: 'slides'; slug: string; locales: Locale[]; content: Localized<LegacySlide[]> }
  | { kind: 'reviews'; slug: string; locales: Locale[]; content: Localized<LegacyReviews> }
  | { kind: 'position'; slug: string; locales: Locale[]; content: Localized<LegacyPosition> }
  | { kind: 'form'; slug: string; locales: Locale[]; content: Localized<LegacyForm> }
/** `dir` is null for the root book. `nav` and `home` come from the home page of the book in each language. */
export type SiteBook = {
  dir: string | null
  slug: string
  isRoot: boolean
  layout: HomeLayout
  nav: Localized<LegacyNavItem[]>
  home: Localized<LegacyHome>
  pages: SitePage[]
}
/** Every image value in here is canonical (see `canonicalRef`). */
export type LegacySite = {
  root: string
  head: LegacyHead
  hotspotBoxes: Record<string, HotspotBox>
  books: SiteBook[]
  pages: LegacyPageRef[]
}
export type Issue = { level: 'fatal' | 'warning' | 'info'; code: string; where: string; detail: string }
