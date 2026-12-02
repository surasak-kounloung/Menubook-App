import { APIError, type CollectionBeforeDeleteHook, type CollectionSlug, type GlobalSlug, type Payload, type PayloadRequest } from 'payload'

import { toId, type Id } from '@/lib/ids'

/**
 * Where an image can be used. `path` is the field path inside the document (arrays are
 * walked automatically); `localized` names the one path segment that holds one value per language.
 */
type MediaUse = { collection: CollectionSlug; path: string[]; localized?: string } | { global: GlobalSlug; path: string[]; localized?: string }

const MEDIA_USES: MediaUse[] = [
  { collection: 'books', path: ['home', 'banners', 'image'], localized: 'banners' },
  { collection: 'books', path: ['home', 'background'], localized: 'background' },
  { collection: 'books', path: ['home', 'menuButtons', 'image'], localized: 'menuButtons' },
  { collection: 'slide-pages', path: ['slides', 'image'], localized: 'slides' },
  { collection: 'reviews', path: ['cardImage'] },
  { collection: 'reviews', path: ['popupImage'], localized: 'popupImage' },
  { collection: 'position-pages', path: ['image'], localized: 'image' },
  { global: 'site-settings', path: ['logo'] },
  { global: 'site-settings', path: ['favicon'] },
  { global: 'site-settings', path: ['ogImage'] },
]

/** Collections that point at a book, with the field that holds the reference. */
const BOOK_REFERRERS: CollectionSlug[] = ['slide-pages', 'review-pages', 'form-pages', 'position-pages', 'reviews', 'review-categories']

type Doc = Record<string, unknown>

const sameId = (a: unknown, b: Id) => a !== undefined && a !== null && String(a) === String(b)

/** Collects the language of every place in `value` (read with locale 'all') that holds `target`. */
function findLocales(value: unknown, path: string[], localized: string | undefined, target: Id, locale?: string): (string | undefined)[] {
  if (value === null || value === undefined) return []
  if (path.length === 0) return sameId(toId(value), target) ? [locale] : []
  if (Array.isArray(value)) return value.flatMap((item) => findLocales(item, path, localized, target, locale))
  if (typeof value !== 'object') return []
  const [key, ...rest] = path
  const child = (value as Doc)[key]
  if (key === localized && child && typeof child === 'object' && !Array.isArray(child) && !('id' in child)) {
    return Object.entries(child).flatMap(([lang, v]) => findLocales(v, rest, undefined, target, lang))
  }
  return findLocales(child, rest, localized, target, locale)
}

function collectionLabel(payload: Payload, slug: CollectionSlug, form: 'singular' | 'plural' = 'singular'): string {
  const label = payload.collections[slug]?.config.labels?.[form]
  return typeof label === 'string' ? label : slug
}

function globalLabel(payload: Payload, slug: GlobalSlug): string {
  const label = payload.globals.config.find((g) => g.slug === slug)?.label
  return typeof label === 'string' ? label : slug
}

/** Names a document for the editor: its slug, else its alt text (any language), else its id. */
function describeDoc(doc: Doc): string {
  if (typeof doc.slug === 'string') return doc.slug
  const alt = doc.alt
  const text = typeof alt === 'string' ? alt : alt && typeof alt === 'object' ? Object.values(alt).find((v) => typeof v === 'string' && v) : undefined
  return typeof text === 'string' ? text : `#${String(doc.id)}`
}

/**
 * Lists every place that shows the image, in every language, e.g. 'หน้าสไลด์ promotion (en)'.
 * Documents are read with `locale: 'all'` and inspected in code, because a `where` on a
 * localized field only looks at one language.
 */
export async function findMediaUsage(payload: Payload, mediaId: Id, req?: PayloadRequest): Promise<string[]> {
  const found = new Set<string>()
  for (const use of MEDIA_USES) {
    const read = { locale: 'all' as const, depth: 0, req, overrideAccess: true }
    if ('global' in use) {
      const doc = (await payload.findGlobal({ slug: use.global, ...read })) as unknown as Doc
      for (const locale of findLocales(doc, use.path, use.localized, mediaId)) {
        found.add(`${globalLabel(payload, use.global)}${locale ? ` (${locale})` : ''}`)
      }
      continue
    }
    const { docs } = await payload.find({ collection: use.collection, pagination: false, ...read })
    for (const doc of docs as unknown as Doc[]) {
      for (const locale of findLocales(doc, use.path, use.localized, mediaId)) {
        found.add(`${collectionLabel(payload, use.collection)} ${describeDoc(doc)}${locale ? ` (${locale})` : ''}`)
      }
    }
  }
  return [...found]
}

const skipped = (req: PayloadRequest) => req.context?.skipDeleteGuards === true

export const mediaInUseGuard: CollectionBeforeDeleteHook = async ({ id, req }) => {
  if (skipped(req)) return
  const usage = await findMediaUsage(req.payload, id, req)
  if (usage.length > 0) {
    throw new APIError(`ลบรูปนี้ไม่ได้ เพราะยังถูกใช้งานอยู่ที่: ${usage.join(', ')} กรุณาเปลี่ยนหรือเอารูปออกจากที่เหล่านี้ก่อน`, 400)
  }
}

export const bookInUseGuard: CollectionBeforeDeleteHook = async ({ id, req }) => {
  if (skipped(req)) return
  const parts: string[] = []
  for (const collection of BOOK_REFERRERS) {
    const { totalDocs } = await req.payload.count({ collection, req, overrideAccess: true, where: { book: { equals: id } } })
    if (totalDocs > 0) parts.push(`${collectionLabel(req.payload, collection, 'plural')} ${totalDocs} รายการ`)
  }
  if (parts.length > 0) {
    throw new APIError(`ลบสมุดนี้ไม่ได้ เพราะยังมีเนื้อหาอยู่ในสมุด: ${parts.join(', ')} กรุณาลบเนื้อหาเหล่านี้ก่อน`, 400)
  }
}

export const categoryInUseGuard: CollectionBeforeDeleteHook = async ({ id, req }) => {
  if (skipped(req)) return
  const { payload } = req
  const find = { req, overrideAccess: true, depth: 0, pagination: false as const }
  const reviews = await payload.find({ collection: 'reviews', where: { categories: { equals: id } }, ...find })
  const pages = await payload.find({ collection: 'review-pages', where: { 'filterGroups.categories': { equals: id } }, ...find })
  const parts = [
    ...(reviews.docs.length > 0
      ? [`${collectionLabel(payload, 'reviews')} ${reviews.docs.length} รายการ (${reviews.docs.map((d) => describeDoc(d as unknown as Doc)).join(', ')})`]
      : []),
    ...pages.docs.map((d) => `${collectionLabel(payload, 'review-pages')} ${d.slug} (กลุ่มตัวกรอง)`),
  ]
  if (parts.length > 0) {
    throw new APIError(`ลบหมวดนี้ไม่ได้ เพราะยังถูกใช้งานอยู่ที่: ${parts.join(', ')} กรุณาเอาหมวดออกจากที่เหล่านี้ก่อน`, 400)
  }
}
