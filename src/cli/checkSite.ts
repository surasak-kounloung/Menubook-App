import { existsSync, statSync } from 'node:fs'

import { parse } from 'node-html-parser'

import { ADMIN_ROUTE } from '../lib/adminRoute'
import { classifyLegacyPath, findBookDirs, findLegacyPages } from '../migration/legacy/paths'

export type SiteProblem = { url: string; problem: string }
export type SiteCheck = { pages: number; images: number; problems: SiteProblem[] }

/** Paths that must answer 404: a missing page, and a missing page inside a book. */
export const NOT_FOUND_PROBES: readonly string[] = ['/no-such-page/', '/coolyag/no-such-page/']

const ADMIN_LOGIN = `${ADMIN_ROUTE}/login`
const IMAGE_PREFIXES = ['/media/', '/assets/']
const DEFAULT_CONCURRENCY = 8

/** The URL path of every page of the legacy site under `root` (`/`, `/promotion/`, ...), sorted. */
export function legacyUrlPaths(root: string): string[] {
  const files = findLegacyPages(root)
  const bookDirs = findBookDirs(root, files)
  return files.map((file) => classifyLegacyPath(file, bookDirs).urlPath).sort()
}

export function parseCheckSiteArgs(argv: string[]): { baseUrl: string; legacyRoot: string } {
  const value = (flag: string): string => {
    const at = argv.indexOf(flag)
    const found = at === -1 ? undefined : argv[at + 1]
    if (!found || found.startsWith('--')) {
      throw new Error(`ใช้แบบนี้: npm run check:site -- --base <ที่อยู่ของ App เช่น http://127.0.0.1:3000> --legacy <โฟลเดอร์เว็บเดิม> (ขาด ${flag})`)
    }
    return found
  }
  const baseUrl = value('--base')
  const legacyRoot = value('--legacy')
  try {
    new URL(baseUrl)
  } catch {
    throw new Error(`--base ต้องเป็นที่อยู่เต็มของ App เช่น http://127.0.0.1:3000 แต่ได้ "${baseUrl}"`)
  }
  if (!existsSync(legacyRoot) || !statSync(legacyRoot).isDirectory()) {
    throw new Error(`ไม่พบโฟลเดอร์เว็บเดิมที่ระบุใน --legacy: ${legacyRoot}`)
  }
  return { baseUrl, legacyRoot }
}

/** Runs `task` over `items` with at most `limit` in flight. */
async function inPool<T>(items: readonly T[], limit: number, task: (item: T) => Promise<void>): Promise<void> {
  let next = 0
  const worker = async (): Promise<void> => {
    while (next < items.length) await task(items[next++])
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
}

/** The `src` of every `<img>` and the `url(...)` of every `style` attribute of a page (`getAttribute` already decodes `&quot;`). */
function imageSources(html: string): string[] {
  const root = parse(html)
  const sources: string[] = []
  for (const img of root.querySelectorAll('img')) {
    const src = img.getAttribute('src')?.trim()
    if (src) sources.push(src)
  }
  for (const element of root.querySelectorAll('[style]')) {
    for (const match of (element.getAttribute('style') ?? '').matchAll(/url\(\s*(["']?)(.*?)\1\s*\)/g)) {
      if (match[2]) sources.push(match[2])
    }
  }
  return sources
}

/**
 * Image URLs written in the page text, mostly inside the inlined React Server Components payload
 * (`self.__next_f.push([1,"...\"url\":\"/media/x.jpg\"..."])`), where slides, thumbnails and review popups
 * carry theirs. A `/media/` path counts only where a path starts (after a quote, `(`, `=`, space ...), so
 * `/_next/static/media/...` is not one. Absolute URLs count only when they end in an image extension. A match stops at
 * a quote, `\`, whitespace, `<`, `>` or an unmatched `)`; parentheses inside a file name (`a-(1).webp`) belong to it.
 * An absolute URL whose path starts with `/media/` is the app's own media written with the public domain
 * (`og:image` and `twitter:image` use the site URL of the back office), so its path is opened on the checked app.
 */
const TEXT_MEDIA_PATH = /(?<=["'(=\s,[>])\/media\/(?:[^"\\'\s<>()]|\([^"\\'\s<>()]*\))+/g
const TEXT_IMAGE_URL = /https?:\/\/(?:[^"\\'\s<>()]|\([^"\\'\s<>()]*\))+?\.(?:jpe?g|png|gif|webp|avif|svg)(?:\?[^"\\'\s<>)]*)?(?=["\\'\s<>)]|$)/gi

/** One `self.__next_f.push([1,"..."])` chunk of the inlined React Server Components payload; group 1 is its JSON string literal. */
const FLIGHT_CHUNK = /self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g

/**
 * Next may cut a long string, and so a `/media/...` path, between two chunks. The chunks are decoded and joined in
 * order, and scanned as one text, apart from the rest of the page.
 */
function scanTexts(html: string): string[] {
  const chunks: string[] = []
  const rest = html.replace(FLIGHT_CHUNK, (_chunk, literal: string) => {
    try {
      chunks.push(JSON.parse(literal) as string)
    } catch {
      return _chunk // not a valid string literal: leave it to the plain scan
    }
    return ' '
  })
  return [chunks.join(''), rest]
}

function textImageSources(page: string): string[] {
  const unescape = (match: string): string => match.replaceAll('&amp;', '&').replaceAll('\\u0026', '&')
  const ownMedia = (source: string): string => {
    try {
      const url = new URL(source)
      return url.pathname.startsWith('/media/') ? url.pathname + url.search : source
    } catch {
      return source
    }
  }
  return scanTexts(page).flatMap((text) =>
    [...text.matchAll(TEXT_MEDIA_PATH), ...text.matchAll(TEXT_IMAGE_URL)].map((match) => ownMedia(unescape(match[0]))),
  )
}

function answered(response: Response): string {
  const location = response.headers.get('location')
  const redirect = response.status >= 300 && response.status < 400 && location ? ` ไปที่ ${location}` : ''
  return `ตอบ ${response.status}${redirect}`
}

export async function checkSite(opts: {
  baseUrl: string
  legacyRoot: string
  fetch?: typeof fetch
  concurrency?: number
}): Promise<SiteCheck> {
  const doFetch = opts.fetch ?? fetch
  const limit = opts.concurrency ?? DEFAULT_CONCURRENCY
  const base = new URL(opts.baseUrl)
  const get = (urlPath: string): Promise<Response> => doFetch(new URL(urlPath, base), { redirect: 'manual' })
  const problems: SiteProblem[] = []
  const imagePaths = new Set<string>()

  const pages = legacyUrlPaths(opts.legacyRoot)
  if (pages.length === 0) {
    problems.push({ url: opts.legacyRoot, problem: 'ไม่พบหน้าเว็บ (index.html) ในโฟลเดอร์นี้ ตรวจ --legacy ว่าชี้ถูกโฟลเดอร์' })
  }
  await inPool(pages, limit, async (pagePath) => {
    const pageUrl = new URL(pagePath, base)
    let response: Response
    let html: string
    try {
      response = await get(pagePath)
      html = await response.text()
    } catch (error) {
      problems.push({ url: pagePath, problem: `เรียกไม่ได้ (${error instanceof Error ? error.message : String(error)})` })
      return
    }
    if (response.status !== 200) {
      problems.push({ url: pagePath, problem: `${answered(response)} ต้องตอบ 200` })
      return
    }
    if (!(response.headers.get('cache-control') ?? '').toLowerCase().includes('no-cache')) {
      problems.push({ url: pagePath, problem: `Cache-Control ต้องมี no-cache แต่ได้ "${response.headers.get('cache-control') ?? ''}"` })
    }
    for (const src of new Set([...imageSources(html), ...textImageSources(html)])) {
      let target: URL
      try {
        target = new URL(src, pageUrl)
      } catch {
        problems.push({ url: pagePath, problem: `รูปจากนอกระบบ: ${src}` })
        continue
      }
      const inSystem = target.origin === base.origin && IMAGE_PREFIXES.some((prefix) => target.pathname.startsWith(prefix))
      if (inSystem) imagePaths.add(target.pathname + target.search)
      else problems.push({ url: pagePath, problem: `รูปจากนอกระบบ: ${src}` })
    }
  })

  const images = [...imagePaths].sort()
  await inPool(images, limit, async (imagePath) => {
    try {
      const response = await get(imagePath)
      await response.arrayBuffer()
      if (response.status !== 200) problems.push({ url: imagePath, problem: `รูปเปิดไม่ได้ ${answered(response)} ต้องตอบ 200` })
    } catch (error) {
      problems.push({ url: imagePath, problem: `รูปเปิดไม่ได้ (${error instanceof Error ? error.message : String(error)})` })
    }
  })

  const probes = [...NOT_FOUND_PROBES.map((probe) => ({ path: probe, want: 404 })), { path: ADMIN_LOGIN, want: 200 }]
  await inPool(probes, limit, async ({ path: probePath, want }) => {
    try {
      const response = await get(probePath)
      await response.arrayBuffer()
      if (response.status !== want) problems.push({ url: probePath, problem: `${answered(response)} ต้องตอบ ${want}` })
    } catch (error) {
      problems.push({ url: probePath, problem: `เรียกไม่ได้ (${error instanceof Error ? error.message : String(error)})` })
    }
  })

  problems.sort((a, b) => a.url.localeCompare(b.url) || a.problem.localeCompare(b.problem))
  return { pages: pages.length, images: images.length, problems }
}

export async function main(argv: string[]): Promise<number> {
  let result: SiteCheck
  try {
    const { baseUrl, legacyRoot } = parseCheckSiteArgs(argv)
    result = await checkSite({ baseUrl, legacyRoot })
  } catch (error) {
    console.log(error instanceof Error ? error.message : String(error))
    return 1
  }
  if (result.problems.length === 0) {
    console.log(`ตรวจ ${result.pages} หน้า รูป ${result.images} รูป: ผ่าน`)
    return 0
  }
  for (const { url, problem } of result.problems) console.log(`${url}: ${problem}`)
  return 1
}
