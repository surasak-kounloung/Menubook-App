import fs from 'node:fs'
import path from 'node:path'

import { LOCALES, type Locale } from '@/lib/urls'
import { canonicalRef } from '../assets'
import { ROOT_BOOK_SLUG } from '../constants'
import { classifyLegacyPath, findBookDirs, findLegacyPages } from './paths'
import { detectKind, parseHead, parseNav } from './parseCommon'
import { parseForm, parseHome, parseHomeBackgroundCss, parseHotspotCss, parsePosition, parseSlides } from './parsePages'
import { parseReviews } from './parseReviews'
import type {
  HomeLayout,
  HotspotBox,
  Issue,
  LegacyHead,
  LegacyHome,
  LegacyNavItem,
  LegacyPageRef,
  LegacyReviews,
  LegacySite,
  Localized,
  SiteBook,
  SitePage,
} from './types'

const EMPTY_HEAD: LegacyHead = { title: '', description: '', canonical: null, ogImage: null, favicon: null, logo: null }

/** What is collected for one book while the pages are read. */
type BookDraft = {
  dir: string | null
  layout: HomeLayout | null
  nav: Localized<LegacyNavItem[]>
  home: Localized<LegacyHome>
  pages: Map<string, { page: SitePage; urlPaths: Partial<Record<Locale, string>> }>
}

/** Reads every page of the legacy site into memory. Bad content is reported as issues, never thrown. */
export function readLegacySite(legacyRoot: string): { site: LegacySite; issues: Issue[] } {
  const issues: Issue[] = []
  const relFiles = findLegacyPages(legacyRoot)
  const bookDirs = findBookDirs(legacyRoot, relFiles)
  const refs = relFiles.map((relFile) => classifyLegacyPath(relFile, bookDirs))
  const hotspotBoxes = readHotspotBoxes(legacyRoot)

  const drafts = new Map<string | null, BookDraft>()
  for (const dir of [null, ...bookDirs]) drafts.set(dir, { dir, layout: null, nav: {}, home: {}, pages: new Map() })
  let head = EMPTY_HEAD

  for (const ref of refs) {
    const html = fs.readFileSync(path.join(legacyRoot, ...ref.relFile.split('/')), 'utf8')
    const detected = detectKind(html)
    if (!detected) {
      issues.push({ level: 'fatal', code: 'unknown-page-kind', where: ref.urlPath, detail: `${ref.relFile} ไม่ใช่หน้าแรก หน้าสไลด์ หน้ารีวิว หน้าตำแหน่ง หรือหน้าแบบฟอร์ม ระบบจึงไม่รู้ว่าจะนำเข้าอย่างไร` })
      continue
    }
    const draft = drafts.get(ref.bookDir)!
    if (detected.kind === 'home') {
      if (ref.pagePath.length > 0) {
        issues.push({ level: 'warning', code: 'home-not-at-book-root', where: ref.urlPath, detail: `${ref.relFile} ดูเหมือนหน้าแรก แต่อยู่ในโฟลเดอร์ของหน้าอื่นในสมุด จึงไม่นำเข้า` })
        continue
      }
      const layout = detected.layout!
      draft.layout ??= layout
      draft.nav[ref.locale] = parseNav(html)
      draft.home[ref.locale] = canonicalHome(parseHome(html, layout), ref.relFile)
      if (ref.bookDir === null && ref.locale === 'th') head = canonicalHead(parseHead(html), ref.relFile)
      continue
    }
    addPage(draft, ref, html, detected.kind, hotspotBoxes, issues)
  }

  const books = [...drafts.values()].map((draft) => finishBook(draft, legacyRoot, issues)).sort(compareBooks)
  addRootBackground(books[0], legacyRoot)
  if (!drafts.get(null)!.home.th) {
    issues.push({ level: 'fatal', code: 'no-root-home', where: '/', detail: 'ไม่พบ index.html ที่โฟลเดอร์บนสุดของเว็บเดิม หรือไฟล์นั้นไม่ใช่หน้าแรก' })
  }
  return { site: { root: legacyRoot, head, hotspotBoxes, books, pages: refs }, issues }
}

function readHotspotBoxes(legacyRoot: string): Record<string, HotspotBox> {
  const file = path.join(legacyRoot, 'assets', 'css', 'promotion.css')
  return fs.existsSync(file) ? parseHotspotCss(fs.readFileSync(file, 'utf8')) : {}
}

/** The background of the main home comes from its stylesheet; only the Thai home has it. */
function addRootBackground(root: SiteBook, legacyRoot: string): void {
  const file = path.join(legacyRoot, 'assets', 'css', 'home.css')
  const th = root.home.th
  if (!th || !fs.existsSync(file)) return
  const url = parseHomeBackgroundCss(fs.readFileSync(file, 'utf8'))
  th.background = url ? canonicalRef(url, 'assets/css/home.css') : null
}

function addPage(
  draft: BookDraft,
  ref: LegacyPageRef,
  html: string,
  kind: 'slides' | 'reviews' | 'position' | 'form',
  hotspotBoxes: Record<string, HotspotBox>,
  issues: Issue[],
): void {
  const key = ref.pagePath.join('/')
  const slug = ref.pagePath[ref.pagePath.length - 1] ?? ''
  let entry = draft.pages.get(key)
  if (!entry) {
    entry = { page: emptyPage(kind, slug), urlPaths: {} }
    draft.pages.set(key, entry)
  }
  const { page } = entry
  if (page.kind !== kind) {
    issues.push({ level: 'fatal', code: 'page-kind-differs', where: ref.urlPath, detail: `${ref.relFile} เป็นหน้าแบบ ${kind} แต่หน้าเดียวกันในภาษาอื่นเป็นหน้าแบบ ${page.kind}` })
    return
  }
  const rel = ref.relFile
  if (page.kind === 'slides') {
    const slides = parseSlides(html).map((slide) => ({ ...slide, image: canonicalRef(slide.image, rel) }))
    page.content[ref.locale] = slides
    const missing = new Set<string>()
    for (const slide of slides) for (const hotspot of slide.hotspots) if (!(hotspot.name in hotspotBoxes)) missing.add(hotspot.name)
    for (const name of missing) {
      issues.push({ level: 'warning', code: 'hotspot-box-missing', where: ref.urlPath, detail: `ลิงก์ "${name}" บนสไลด์ไม่มีการกำหนดตำแหน่งใน assets/css/promotion.css` })
    }
  } else if (page.kind === 'reviews') {
    const reviews = parseReviews(html)
    page.content[ref.locale] = {
      ...reviews,
      items: reviews.items.map((item) => ({ ...item, cardImage: canonicalRef(item.cardImage, rel), popupImage: canonicalRef(item.popupImage, rel) })),
    }
  } else if (page.kind === 'position') {
    const position = parsePosition(html)
    page.content[ref.locale] = { ...position, image: canonicalRef(position.image, rel) }
  } else {
    page.content[ref.locale] = parseForm(html)
  }
  entry.urlPaths[ref.locale] = ref.urlPath
}

function emptyPage(kind: 'slides' | 'reviews' | 'position' | 'form', slug: string): SitePage {
  return { kind, slug, locales: [], content: {} } as SitePage
}

function finishBook(draft: BookDraft, legacyRoot: string, issues: Issue[]): SiteBook {
  const pages = [...draft.pages.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  for (const [, { page, urlPaths }] of pages) {
    page.locales = LOCALES.filter((locale) => page.content[locale] !== undefined)
    if (page.kind === 'reviews') checkReviews(page.content, urlPaths, legacyRoot, issues)
  }
  return {
    dir: draft.dir,
    slug: draft.dir ?? ROOT_BOOK_SLUG,
    isRoot: draft.dir === null,
    layout: draft.layout ?? 'main',
    nav: draft.nav,
    home: draft.home,
    pages: pages.map(([, { page }]) => page),
  }
}

function compareBooks(a: SiteBook, b: SiteBook): number {
  if (a.isRoot !== b.isRoot) return a.isRoot ? -1 : 1
  return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0
}

/** Compares each language with the first one that has the page: item counts, then card images, then classes. */
function checkReviews(content: Localized<LegacyReviews>, urlPaths: Partial<Record<Locale, string>>, legacyRoot: string, issues: Issue[]): void {
  const locales = LOCALES.filter((locale) => content[locale])
  const baseLocale = locales[0]
  if (!baseLocale) return
  const base = content[baseLocale]!
  for (const locale of locales.slice(1)) {
    const other = content[locale]!
    const where = urlPaths[locale] ?? ''
    if (other.items.length !== base.items.length) {
      issues.push({ level: 'fatal', code: 'review-count-differs', where, detail: `หน้าภาษา ${locale} มีรีวิว ${other.items.length} รายการ แต่หน้าภาษา ${baseLocale} มี ${base.items.length} รายการ` })
      continue
    }
    other.items.forEach((item, index) => {
      const baseItem = base.items[index]
      if (!sameCard(baseItem.cardImage, item.cardImage, legacyRoot)) {
        issues.push({ level: 'fatal', code: 'review-card-differs', where, detail: `รีวิวลำดับที่ ${index + 1}: รูปการ์ดในหน้าภาษา ${baseLocale} คือ ${baseItem.cardImage} แต่ในหน้าภาษา ${locale} คือ ${item.cardImage}` })
      }
      if (baseItem.classes.join(' ') !== item.classes.join(' ')) {
        issues.push({ level: 'info', code: 'review-class-differs', where, detail: `รีวิวลำดับที่ ${index + 1}: class ในหน้าภาษา ${baseLocale} คือ "${baseItem.classes.join(' ')}" แต่ในหน้าภาษา ${locale} คือ "${item.classes.join(' ')}"` })
      }
    })
  }
}

/** Same ref, or the same bytes; when a local file is missing only the file names can be compared. */
function sameCard(a: string, b: string, legacyRoot: string): boolean {
  if (a === b) return true
  if (isUrl(a) || isUrl(b)) return false
  const fileA = path.join(legacyRoot, ...a.split('/'))
  const fileB = path.join(legacyRoot, ...b.split('/'))
  const haveA = isFile(fileA)
  const haveB = isFile(fileB)
  if (haveA && haveB) return fs.readFileSync(fileA).equals(fs.readFileSync(fileB))
  return path.posix.basename(a) === path.posix.basename(b)
}

function isUrl(ref: string): boolean {
  return /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(ref)
}

function isFile(file: string): boolean {
  try {
    return fs.statSync(file).isFile()
  } catch {
    return false
  }
}

function canonicalHome(home: LegacyHome, relFile: string): LegacyHome {
  return {
    ...home,
    banners: home.banners.map((src) => canonicalRef(src, relFile)),
    background: home.background === null ? null : canonicalRef(home.background, relFile),
    menuButtons: home.menuButtons.map((button) => ({ ...button, image: canonicalRef(button.image, relFile) })),
  }
}

function canonicalHead(head: LegacyHead, relFile: string): LegacyHead {
  const fix = (value: string | null) => (value === null ? null : canonicalRef(value, relFile))
  return { ...head, ogImage: fix(head.ogImage), favicon: fix(head.favicon), logo: fix(head.logo) }
}

/**
 * Every image the site refers to, once each, in order of first appearance; empty values are left out.
 * These are the fields `readLegacySite` makes canonical (head, homes, slides, reviews, positions): keep the two in step.
 */
export function siteImageRefs(site: LegacySite): string[] {
  const refs = new Set<string>()
  const add = (ref: string | null) => {
    if (ref) refs.add(ref)
  }
  add(site.head.logo)
  add(site.head.favicon)
  add(site.head.ogImage)
  for (const book of site.books) {
    for (const locale of LOCALES) {
      const home = book.home[locale]
      if (!home) continue
      home.banners.forEach(add)
      add(home.background)
      for (const button of home.menuButtons) add(button.image)
    }
    for (const page of book.pages) {
      for (const locale of page.locales) {
        if (page.kind === 'slides') for (const slide of page.content[locale] ?? []) add(slide.image)
        else if (page.kind === 'reviews') for (const item of page.content[locale]?.items ?? []) [item.cardImage, item.popupImage].forEach(add)
        else if (page.kind === 'position') add(page.content[locale]?.image ?? null)
      }
    }
  }
  return [...refs]
}
