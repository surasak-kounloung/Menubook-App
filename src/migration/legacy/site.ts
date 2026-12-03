import fs from 'node:fs'
import path from 'node:path'

import { LOCALES, RESERVED_BOOK_SLUGS, RESERVED_PAGE_SLUGS, SLUG_PATTERN, type Locale } from '@/lib/urls'
import { canonicalRef } from '../assets'
import { categoryCode, ROOT_BOOK_SLUG } from '../constants'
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

/**
 * Reads every page of the legacy site into memory. Bad content is reported as issues, never thrown; what the
 * back office would refuse (slugs, category codes, a form with no destination) or what the app's URL scheme
 * cannot express is a fatal issue, so that a dry run finds it before anything is written.
 */
export function readLegacySite(legacyRoot: string): { site: LegacySite; issues: Issue[] } {
  const issues: Issue[] = []
  const relFiles = findLegacyPages(legacyRoot)
  const bookDirs = findBookDirs(legacyRoot, relFiles)
  checkBookSlugs(bookDirs, issues)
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
        issues.push({ level: 'fatal', code: 'home-not-at-book-root', where: ref.urlPath, detail: `${ref.relFile} เป็นหน้าแรก แต่อยู่ในโฟลเดอร์ของหน้าอื่นในสมุด ระบบใหม่มีหน้าแรกได้เฉพาะที่โฟลเดอร์ของสมุด จึงนำเข้าไม่ได้ และ URL เดิมของหน้านี้จะเปิดไม่ได้` })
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
  const pathProblem = pagePathProblem(ref.pagePath, kind)
  if (pathProblem) {
    issues.push({ level: 'fatal', code: 'page-path-unsupported', where: ref.urlPath, detail: `${ref.relFile}: ${pathProblem} ระบบใหม่จึงเปิดหน้านี้ที่ URL เดิมไม่ได้` })
    return
  }
  const key = ref.pagePath.join('/')
  const slug = ref.pagePath[ref.pagePath.length - 1]
  let entry = draft.pages.get(key)
  if (!entry) {
    const slugIssue = slugProblem(slug, reservedPageSlugs(kind, ref.bookDir === null))
    if (slugIssue) {
      issues.push({ level: 'fatal', code: 'page-slug-invalid', where: ref.urlPath, detail: `${ref.relFile}: ใช้ชื่อโฟลเดอร์ "${slug}" เป็น slug ของหน้าไม่ได้: ${slugIssue}` })
    }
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
    const form = parseForm(html)
    if (form.actionUrl === '') {
      issues.push({ level: 'fatal', code: 'form-action-missing', where: ref.urlPath, detail: `${ref.relFile}: ไม่พบ URL ปลายทางของ Google Forms (บรรทัด action = '...') ในสคริปต์ของหน้า` })
    }
    page.content[ref.locale] = form
  }
  entry.urlPaths[ref.locale] = ref.urlPath
}

function emptyPage(kind: 'slides' | 'reviews' | 'position' | 'form', slug: string): SitePage {
  return { kind, slug, locales: [], content: {} } as SitePage
}

/** Why the app's URL scheme (`/{slug}/` or `/position/{slug}/` inside a book and language) cannot express this page, or null. */
function pagePathProblem(pagePath: string[], kind: SitePage['kind']): string | null {
  const inPositionFolder = pagePath[0] === 'position'
  if (kind === 'position') return inPositionFolder && pagePath.length === 2 ? null : 'หน้าตำแหน่งต้องอยู่ในโฟลเดอร์ position/{ชื่อหน้า}/ ของสมุด'
  if (inPositionFolder) return `โฟลเดอร์ position/ มีได้เฉพาะหน้าตำแหน่ง แต่หน้านี้เป็นหน้าแบบ ${kind}`
  if (pagePath.length === 0) return `หน้านี้อยู่ที่ตำแหน่งของหน้าแรกของสมุด แต่เป็นหน้าแบบ ${kind}`
  return pagePath.length === 1 ? null : 'หน้าอยู่ในโฟลเดอร์ซ้อนกันหลายชั้น แต่ในสมุดหนึ่งเล่มหน้ามีได้เพียงชั้นเดียว'
}

/**
 * The slugs the back office keeps for itself: for every page those of `pageFields`; a top-level page of the root book
 * has no prefix in its URL, so the system's routes are kept too (as `uniquePageSlug` does).
 */
function reservedPageSlugs(kind: SitePage['kind'], isRootBook: boolean): readonly string[] {
  return isRootBook && kind !== 'position' ? [...RESERVED_PAGE_SLUGS, ...RESERVED_BOOK_SLUGS] : RESERVED_PAGE_SLUGS
}

/** Why the back office would refuse `slug` (the pattern and the reserved names it validates with), or null. */
function slugProblem(slug: string, reserved: readonly string[]): string | null {
  if (!SLUG_PATTERN.test(slug)) return 'slug ใช้ได้เฉพาะตัวพิมพ์เล็ก a-z ตัวเลข 0-9 และเครื่องหมาย - เท่านั้น'
  if (reserved.includes(slug)) return `"${slug}" เป็นชื่อที่ระบบสงวนไว้`
  return null
}

/** A book's folder name becomes its slug. */
function checkBookSlugs(bookDirs: string[], issues: Issue[]): void {
  for (const dir of bookDirs) {
    const problem = slugProblem(dir, RESERVED_BOOK_SLUGS)
    if (problem) {
      issues.push({ level: 'fatal', code: 'book-slug-invalid', where: `/${dir}/`, detail: `โฟลเดอร์ ${dir}/ เป็นสมุดเมนู แต่ใช้ชื่อโฟลเดอร์เป็น slug ของสมุดไม่ได้: ${problem}` })
    }
  }
}

function finishBook(draft: BookDraft, legacyRoot: string, issues: Issue[]): SiteBook {
  const pages = [...draft.pages.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  for (const [, { page, urlPaths }] of pages) {
    page.locales = LOCALES.filter((locale) => page.content[locale] !== undefined)
    if (page.kind === 'reviews') {
      checkCategoryCodes(page, urlPaths, issues)
      checkReviews(page.content, urlPaths, legacyRoot, issues)
    }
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

/**
 * The import makes a category of every filter option and review class of the page's first language (see
 * `importReviews`); each code must pass the rule the back office validates category codes with.
 */
function checkCategoryCodes(page: Extract<SitePage, { kind: 'reviews' }>, urlPaths: Partial<Record<Locale, string>>, issues: Issue[]): void {
  const base = page.locales[0]
  const content = base ? page.content[base] : undefined
  if (!base || !content) return
  const fatal = (detail: string) => issues.push({ level: 'fatal', code: 'review-category-invalid', where: urlPaths[base] ?? '', detail })
  for (const group of content.groups) {
    for (const option of group.options) {
      const problem = categoryCodeProblem(option.code)
      if (problem) fatal(`ตัวเลือก "${option.label}" ในกลุ่มตัวกรอง "${group.label}": ${problem}`)
    }
  }
  content.items.forEach((item, index) => {
    for (const cls of item.classes) {
      const problem = categoryCodeProblem(cls)
      if (problem) fatal(`รีวิวลำดับที่ ${index + 1} (class "${item.classes.join(' ')}"): ${problem}`)
    }
  })
}

function categoryCodeProblem(legacy: string): string | null {
  const code = categoryCode(legacy)
  if (code === '') return 'ไม่มีรหัสหมวด (value ของช่องเลือกว่าง)'
  if (!SLUG_PATTERN.test(code)) return `รหัสหมวด "${code}" ใช้ไม่ได้ รหัสหมวดใช้ได้เฉพาะตัวพิมพ์เล็ก a-z ตัวเลข 0-9 และเครื่องหมาย - เท่านั้น`
  return null
}

/**
 * Compares each language with the first one that has the page: item counts, then card images, classes and whether
 * the item is shown. The import takes classes and visibility from the first language, so those differences are information.
 */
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
      if (baseItem.visible !== item.visible) {
        const state = (visible: boolean) => (visible ? 'แสดงอยู่' : 'ถูกซ่อนไว้ (อยู่ใน comment)')
        issues.push({ level: 'info', code: 'review-visibility-differs', where, detail: `รีวิวลำดับที่ ${index + 1}: ในหน้าภาษา ${baseLocale} ${state(baseItem.visible)} แต่ในหน้าภาษา ${locale} ${state(item.visible)} ระบบใหม่ใช้ค่าของหน้าภาษา ${baseLocale} กับทุกภาษา` })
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
