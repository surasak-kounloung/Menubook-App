import { parse } from 'node-html-parser'

import { classifyLegacyPath, findBookDirs, findLegacyPages } from '../migration/legacy/paths'

export type SiteProblem = { url: string; problem: string }
export type SiteCheck = { pages: number; images: number; problems: SiteProblem[] }

/** Paths that must answer 404: a missing page, and a missing page inside a book. */
export const NOT_FOUND_PROBES: readonly string[] = ['/no-such-page/', '/coolyag/no-such-page/']

const ADMIN_LOGIN = '/admin/login'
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
  return { baseUrl: value('--base'), legacyRoot: value('--legacy') }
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
  await inPool(pages, limit, async (pagePath) => {
    const pageUrl = new URL(pagePath, base)
    let response: Response
    try {
      response = await get(pagePath)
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
    for (const src of new Set(imageSources(await response.text()))) {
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
