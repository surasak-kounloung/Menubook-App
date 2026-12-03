import {
  APIError,
  isolateObjectProperty,
  type CollectionBeforeDeleteHook,
  type CollectionSlug,
  type FlattenedField,
  type GlobalSlug,
  type Payload,
  type PayloadRequest,
} from 'payload'

import { toId, type Id } from '@/lib/ids'

/**
 * A place in a document that can hold a reference. `path` is the field path inside the document
 * (arrays are walked automatically); `localized` names the one path segment that holds one value
 * per language. Lists below are checked against the whole config by a test.
 */
type Place = { path: string[]; localized?: string }
export type CollectionUse = Place & { collection: CollectionSlug }
export type Use = CollectionUse | (Place & { global: GlobalSlug })

/** Every place an image can be used. */
export const MEDIA_USES: Use[] = [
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

/** Every use of the shared link field (`linkField()`); its `page` points at a page or a book. */
export const LINK_USES: CollectionUse[] = [
  { collection: 'books', path: ['nav', 'link', 'page'], localized: 'nav' },
  { collection: 'books', path: ['home', 'menuButtons', 'link', 'page'], localized: 'menuButtons' },
  { collection: 'slide-pages', path: ['slides', 'hotspots', 'link', 'page'], localized: 'slides' },
]

/** Collections whose documents belong to a book: each of them holds the book in its top-level field `book`. */
export const BOOK_REFERRERS: CollectionSlug[] = ['slide-pages', 'review-pages', 'form-pages', 'position-pages', 'reviews', 'review-categories']

type Doc = Record<string, unknown>
/** Tells whether the value found at the end of a path is the reference being looked for. */
type Matches = (value: unknown) => boolean
/** A document that can be the target of a link. */
export type LinkTarget = { collection: CollectionSlug; id: Id }

const isDoc = (value: unknown): value is Doc => typeof value === 'object' && value !== null && !Array.isArray(value)
const sameId = (a: unknown, b: Id) => a !== undefined && a !== null && String(a) === String(b)

const isImage =
  (mediaId: Id): Matches =>
  (value) =>
    sameId(toId(value), mediaId)

const linksTo =
  ({ collection, id }: LinkTarget): Matches =>
  (value) =>
    isDoc(value) && value.relationTo === collection && sameId(toId(value.value), id)

/** Collects the language of every place in `value` (read with locale 'all') where `matches` holds. */
function findLocales(value: unknown, path: string[], localized: string | undefined, matches: Matches, locale?: string): (string | undefined)[] {
  if (value === null || value === undefined) return []
  if (path.length === 0) return matches(value) ? [locale] : []
  if (Array.isArray(value)) return value.flatMap((item) => findLocales(item, path, localized, matches, locale))
  if (!isDoc(value)) return []
  const [key, ...rest] = path
  const child = value[key]
  if (key === localized && isDoc(child) && !('id' in child)) {
    return Object.entries(child).flatMap(([lang, v]) => findLocales(v, rest, undefined, matches, lang))
  }
  return findLocales(child, rest, localized, matches, locale)
}

function collectionLabel(payload: Payload, slug: CollectionSlug, form: 'singular' | 'plural' = 'singular'): string {
  const label = payload.collections[slug]?.config.labels?.[form]
  return typeof label === 'string' ? label : slug
}

/** The label an editor looks for: the innermost list (array) on the path, otherwise the field itself. */
function placeLabel(fields: FlattenedField[], path: string[]): string {
  let current = fields
  let list: FlattenedField | undefined
  let leaf: FlattenedField | undefined
  for (const name of path) {
    leaf = current.find((field) => field.name === name)
    if (!leaf) break
    if (leaf.type === 'array') list = leaf
    current = 'flattenedFields' in leaf ? leaf.flattenedFields : []
  }
  const label = (list ?? leaf)?.label
  return typeof label === 'string' ? label : path[path.length - 1]
}

/** Names a document for the editor: its slug, else its alt text (any language), else its id. */
function describeDoc(doc: Doc): string {
  if (typeof doc.slug === 'string') return doc.slug
  const alt = doc.alt
  const text = typeof alt === 'string' ? alt : alt && typeof alt === 'object' ? Object.values(alt).find((v) => typeof v === 'string' && v) : undefined
  return typeof text === 'string' ? text : `#${String(doc.id)}`
}

const withLocale = (where: string, locale: string | undefined) => (locale ? `${where} (${locale})` : where)

/**
 * Lists every place in `uses` where `matches` holds, in every language, in the form
 * `<collection label> <document> : <field label> (<language>)`, e.g. 'หน้าสไลด์ promotion : สไลด์ (en)'.
 * Documents are read with `locale: 'all'` and inspected in code, because a `where` on a localized
 * field only looks at one language. The document `self` is skipped.
 */
async function findUsage(payload: Payload, uses: Use[], matches: Matches, req?: PayloadRequest, self?: LinkTarget): Promise<string[]> {
  // Reading with locale 'all' sets the request's locale; the delete that called us keeps its own.
  const readReq = req ? isolateObjectProperty(req, ['locale', 'fallbackLocale']) : undefined
  const read = { locale: 'all' as const, depth: 0, req: readReq, overrideAccess: true }
  const found = new Set<string>()
  for (const use of uses) {
    if ('global' in use) {
      const config = payload.globals.config.find((g) => g.slug === use.global)
      const label = typeof config?.label === 'string' ? config.label : use.global
      const doc = (await payload.findGlobal({ slug: use.global, ...read })) as unknown as Doc
      const where = `${label} : ${placeLabel(config?.flattenedFields ?? [], use.path)}`
      for (const locale of findLocales(doc, use.path, use.localized, matches)) found.add(withLocale(where, locale))
      continue
    }
    const fields = payload.collections[use.collection].config.flattenedFields
    const { docs } = await payload.find({ collection: use.collection, pagination: false, ...read })
    for (const doc of docs as unknown as Doc[]) {
      if (self && self.collection === use.collection && sameId(doc.id, self.id)) continue
      const where = `${collectionLabel(payload, use.collection)} ${describeDoc(doc)} : ${placeLabel(fields, use.path)}`
      for (const locale of findLocales(doc, use.path, use.localized, matches)) found.add(withLocale(where, locale))
    }
  }
  return [...found]
}

/** Every place that shows the image, in every language. */
export function findMediaUsage(payload: Payload, mediaId: Id, req?: PayloadRequest): Promise<string[]> {
  return findUsage(payload, MEDIA_USES, isImage(mediaId), req)
}

/** Every link in another document that points at the page or book `target`, in every language. */
export function findLinkUsage(payload: Payload, target: LinkTarget, req?: PayloadRequest): Promise<string[]> {
  return findUsage(payload, LINK_USES, linksTo(target), req, target)
}

/** Bulk wipes (test resets, data migrations) pass `context: { skipDeleteGuards: true }`. */
export const deleteGuardsSkipped = (req: PayloadRequest) => req.context?.skipDeleteGuards === true

export const mediaInUseGuard: CollectionBeforeDeleteHook = async ({ id, req }) => {
  if (deleteGuardsSkipped(req)) return
  const usage = await findMediaUsage(req.payload, id, req)
  if (usage.length > 0) {
    throw new APIError(`ลบรูปนี้ไม่ได้ เพราะยังถูกใช้งานอยู่ที่: ${usage.join(', ')} กรุณาเปลี่ยนหรือเอารูปออกจากที่เหล่านี้ก่อน`, 400)
  }
}

export const pageInUseGuard: CollectionBeforeDeleteHook = async ({ collection, id, req }) => {
  if (deleteGuardsSkipped(req)) return
  const links = await findLinkUsage(req.payload, { collection: collection.slug as CollectionSlug, id }, req)
  if (links.length > 0) {
    throw new APIError(`ลบหน้านี้ไม่ได้ เพราะยังมีลิงก์ชี้มาที่หน้านี้อยู่ที่: ${links.join(', ')} กรุณาเปลี่ยนหรือเอาลิงก์ออกจากที่เหล่านี้ก่อน`, 400)
  }
}

export const bookInUseGuard: CollectionBeforeDeleteHook = async ({ id, req }) => {
  if (deleteGuardsSkipped(req)) return
  const contents: string[] = []
  for (const collection of BOOK_REFERRERS) {
    const { totalDocs } = await req.payload.count({ collection, req, overrideAccess: true, where: { book: { equals: id } } })
    if (totalDocs > 0) contents.push(`${collectionLabel(req.payload, collection, 'plural')} ${totalDocs} รายการ`)
  }
  const links = await findLinkUsage(req.payload, { collection: 'books', id }, req)
  const reasons = [
    ...(contents.length > 0 ? [`ยังมีเนื้อหาอยู่ในสมุด: ${contents.join(', ')} กรุณาลบเนื้อหาเหล่านี้ก่อน`] : []),
    ...(links.length > 0 ? [`ยังมีลิงก์ชี้มาที่สมุดนี้อยู่ที่: ${links.join(', ')} กรุณาเปลี่ยนหรือเอาลิงก์ออกจากที่เหล่านี้ก่อน`] : []),
  ]
  if (reasons.length > 0) throw new APIError(`ลบสมุดนี้ไม่ได้ เพราะ${reasons.join(' และ')}`, 400)
}

export const categoryInUseGuard: CollectionBeforeDeleteHook = async ({ id, req }) => {
  if (deleteGuardsSkipped(req)) return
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
