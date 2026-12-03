import path from 'node:path'
import type { Payload } from 'payload'

import { mediaDir } from '@/lib/mediaDir'
import { LOCALES, type Locale } from '@/lib/urls'
import { resolveAsset } from '../assets'
import { readLegacySite, siteImageRefs } from '../legacy/site'
import type { Issue, LegacySite, SiteBook, SitePage } from '../legacy/types'
import { Collector, type ImportReport, type PageRow } from '../report'
import { importBookLinks, importBooks } from './books'
import { WriteFailedError } from './errors'
import { assertCanWrite, databaseName, wipeContent } from './guard'
import { legacyUrlPath, type PageIndex } from './links'
import { MediaImporter } from './media'
import { importPages } from './pages'
import { importReviews } from './reviews'
import { importSettings } from './settings'

export type ImportOptions = { legacyRoot: string; wpUploadsRoot: string | null; fresh: boolean; confirmWipe: string | null; dryRun: boolean }

type Counts = ImportReport['counts']

const NO_COUNTS: Counts = {
  books: 0,
  slidePages: 0,
  reviewPages: 0,
  reviewCategories: 0,
  reviews: 0,
  positionPages: 0,
  formPages: 0,
  mediaCreated: 0,
  mediaReused: 0,
}

/** A row of the report with what it was made from, so that `imported` can be read back. */
type PageSource = { row: PageRow; book: SiteBook; locale: Locale; page: SitePage | null }

/**
 * Reads the legacy site and, unless it has a fatal issue or this is a dry run, imports it into the database.
 * Throws `MigrationError` when the database may not be written (no readable name, content exists, or the wipe
 * is not confirmed), and `WriteFailedError` for any error once it has begun to change the database.
 *
 * Every image the site refers to is looked up on disk first, whatever the outcome: the missing-file lists are
 * complete after a dry run, a stop on fatal legacy data and a real run alike. A real run adds what the media
 * importer itself found missing, so neither check can leave a file out.
 */
export async function runImport(payload: Payload, opts: ImportOptions): Promise<ImportReport> {
  const { site, issues } = readLegacySite(opts.legacyRoot)
  const roots = { legacyRoot: opts.legacyRoot, wpUploadsRoot: opts.wpUploadsRoot }
  const sources = pageSources(site)
  const files = checkImageFiles(site, roots)
  const report: ImportReport = {
    ok: !issues.some((issue) => issue.level === 'fatal'),
    dryRun: opts.dryRun,
    database: databaseName(process.env.DATABASE_URL),
    mediaDir: mediaFolder(payload),
    legacyRoot: opts.legacyRoot,
    wpUploadsRoot: opts.wpUploadsRoot,
    counts: { ...NO_COUNTS },
    pages: sources.map((source) => source.row),
    missingLegacyFiles: files.missingLegacy,
    missingWpFiles: files.missingWp,
    skipped: [],
    issues: [...issues, ...files.unsupported.map(unsupportedImage)],
  }
  if (!report.ok || opts.dryRun) return report

  await assertCanWrite(payload, opts)
  // From here on the database is being changed, so any error may leave part of the import behind.
  try {
    if (opts.fresh) await wipeContent(payload)

    const media = new MediaImporter(payload, roots)
    const out = new Collector()
    const index: PageIndex = new Map()
    await importSettings(payload, site, media, out)
    await importBooks(payload, site, media, out, index)
    await importPages(payload, site, media, out, index)
    await importReviews(payload, site, media, out, index)
    await importBookLinks(payload, site, media, out, index)

    const pages: PageRow[] = []
    for (const source of sources) pages.push({ ...source.row, imported: await importedItems(payload, source) })
    // The importer's reasons come first: they include what the media library refused.
    const imported = new Set(media.unsupported.map(({ ref }) => ref))
    const unsupported = [...media.unsupported, ...files.unsupported.filter(({ ref }) => !imported.has(ref))]
    return {
      ...report,
      counts: { ...(await countContent(payload)), mediaCreated: media.created, mediaReused: media.reused },
      pages,
      missingLegacyFiles: sortedUnion(files.missingLegacy, media.missingLegacyFiles),
      missingWpFiles: sortedUnion(files.missingWp, media.missingWpFiles),
      skipped: out.skipped,
      issues: [...issues, ...unsupported.map(unsupportedImage)],
    }
  } catch (error) {
    throw new WriteFailedError(error)
  }
}

function sortedUnion(a: string[], b: string[]): string[] {
  return [...new Set([...a, ...b])].sort()
}

/** Where the media library writes image files: the folder of Payload's media collection. */
function mediaFolder(payload: Payload): string {
  return path.resolve(payload.collections.media.config.upload.staticDir ?? mediaDir())
}

/** One row per page of the legacy site in each of its languages, sorted by URL path. */
function pageSources(site: LegacySite): PageSource[] {
  const sources: PageSource[] = []
  for (const book of site.books) {
    for (const locale of LOCALES) {
      if (!book.home[locale]) continue
      sources.push({ row: { urlPath: legacyUrlPath(book, locale, 'home', null), kind: 'home', legacyItems: null, imported: null }, book, locale, page: null })
    }
    for (const page of book.pages) {
      for (const locale of page.locales) {
        const row: PageRow = { urlPath: legacyUrlPath(book, locale, page.kind, page.slug), kind: page.kind, legacyItems: legacyItems(page, locale), imported: null }
        sources.push({ row, book, locale, page })
      }
    }
  }
  return sources.sort((a, b) => (a.row.urlPath < b.row.urlPath ? -1 : a.row.urlPath > b.row.urlPath ? 1 : 0))
}

/** Slides or review items on the legacy page, commented-out ones included. */
function legacyItems(page: SitePage, locale: Locale): number | null {
  if (page.kind === 'slides') return page.content[locale]?.length ?? 0
  if (page.kind === 'reviews') return page.content[locale]?.items.length ?? 0
  return null
}

/** The slides of the page in that language as stored (no fallback to Thai), or the reviews of the book. */
async function importedItems(payload: Payload, { book, locale, page }: PageSource): Promise<number | null> {
  const ofBook = { 'book.slug': { equals: book.slug } }
  if (page?.kind === 'slides') {
    const { docs } = await payload.find({
      collection: 'slide-pages',
      where: { and: [ofBook, { slug: { equals: page.slug } }] },
      locale,
      fallbackLocale: false,
      depth: 0,
      limit: 1,
      overrideAccess: true,
    })
    return docs[0]?.slides?.length ?? 0
  }
  if (page?.kind === 'reviews') return (await payload.count({ collection: 'reviews', where: ofBook, overrideAccess: true })).totalDocs
  return null
}

async function countContent(payload: Payload): Promise<Omit<Counts, 'mediaCreated' | 'mediaReused'>> {
  const count = async (collection: 'books' | 'slide-pages' | 'review-pages' | 'review-categories' | 'reviews' | 'position-pages' | 'form-pages') =>
    (await payload.count({ collection, overrideAccess: true })).totalDocs
  return {
    books: await count('books'),
    slidePages: await count('slide-pages'),
    reviewPages: await count('review-pages'),
    reviewCategories: await count('review-categories'),
    reviews: await count('reviews'),
    positionPages: await count('position-pages'),
    formPages: await count('form-pages'),
  }
}

type ImageCheck = { missingLegacy: string[]; missingWp: string[]; unsupported: Array<{ ref: string; reason: string }> }

/** Every image the site refers to, looked up on disk without importing anything; the lists are sorted. */
function checkImageFiles(site: LegacySite, roots: { legacyRoot: string; wpUploadsRoot: string | null }): ImageCheck {
  const missingLegacy = new Set<string>()
  const missingWp = new Set<string>()
  const unsupported: ImageCheck['unsupported'] = []
  for (const ref of siteImageRefs(site)) {
    const asset = resolveAsset(ref, roots)
    if (asset.kind === 'unsupported') unsupported.push({ ref, reason: asset.reason })
    else if (!asset.exists) (asset.source === 'legacy' ? missingLegacy : missingWp).add(asset.listPath)
  }
  return { missingLegacy: [...missingLegacy].sort(), missingWp: [...missingWp].sort(), unsupported }
}

/** An image reference the media library cannot take; after a real run, whatever needed it is also in the skipped list. */
function unsupportedImage({ ref, reason }: { ref: string; reason: string }): Issue {
  return { level: 'warning', code: 'image-unsupported', where: ref, detail: reason }
}
