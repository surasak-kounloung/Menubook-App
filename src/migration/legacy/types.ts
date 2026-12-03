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
