import type { HTMLElement } from 'node-html-parser'

import { parseDocument, text } from './dom'
import type { HomeLayout, LegacyHead, LegacyLink, LegacyNavItem, LegacyPageKind } from './types'

/** Home pages are told apart by their stylesheet, other pages by the class of their main section. */
const HOME_STYLESHEETS = new Map<string, HomeLayout>([
  ['home.css', 'main'],
  ['home-yag.css', 'coolyag'],
  ['home-picolaser.css', 'picolaser'],
])
const SECTION_KINDS: Array<[selector: string, kind: LegacyPageKind]> = [
  ['section.section-promotion', 'slides'],
  ['section.section-review-beforeafter', 'reviews'],
  ['section.section-position', 'position'],
  ['section.evaluation', 'form'],
]

export function detectKind(html: string): { kind: LegacyPageKind; layout: HomeLayout | null } | null {
  const doc = parseDocument(html)
  for (const link of doc.querySelectorAll('link[rel~="stylesheet"]')) {
    const layout = HOME_STYLESHEETS.get(fileName(link.getAttribute('href') ?? ''))
    if (layout) return { kind: 'home', layout }
  }
  for (const [selector, kind] of SECTION_KINDS) {
    if (doc.querySelector(selector)) return { kind, layout: null }
  }
  return null
}

export function parseHead(html: string): LegacyHead {
  const doc = parseDocument(html)
  const attribute = (selector: string, name: string) => doc.querySelector(selector)?.getAttribute(name)?.trim() || null
  return {
    title: text(doc.querySelector('title')),
    description: attribute('meta[name="description"]', 'content') ?? '',
    canonical: attribute('link[rel="canonical"]', 'href'),
    ogImage: attribute('meta[property="og:image"]', 'content'),
    favicon: attribute('link[rel~="icon"]', 'href'),
    logo: attribute('.header-logo img', 'src'),
  }
}

export function parseNav(html: string): LegacyNavItem[] {
  return parseDocument(html)
    .querySelectorAll('ul.header-navigation a')
    .map((a) => ({ label: text(a), link: linkOf(a) }))
}

function linkOf(a: HTMLElement): LegacyLink {
  return { href: a.getAttribute('href')?.trim() ?? '', newTab: a.getAttribute('target')?.toLowerCase() === '_blank' }
}

/** `../assets/css/home.css?v=2` gives `home.css`. */
function fileName(href: string): string {
  return href.split(/[?#]/)[0].split('/').pop() ?? ''
}
