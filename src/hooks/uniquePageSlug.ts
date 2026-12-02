import { ValidationError, type CollectionBeforeValidateHook, type CollectionSlug, type Payload, type PayloadRequest } from 'payload'

import { RESERVED_BOOK_SLUGS } from '@/lib/urls'

/** Collections whose pages live at `/{book}/{slug}/` and so share one slug space per book. */
export const TOP_LEVEL_PAGE_COLLECTIONS: CollectionSlug[] = ['slide-pages', 'review-pages', 'form-pages']

const COLLECTION_LABELS: Record<string, string> = {
  'slide-pages': 'หน้าสไลด์',
  'review-pages': 'หน้ารีวิว',
  'form-pages': 'หน้าแบบฟอร์ม',
  'position-pages': 'หน้าตำแหน่ง',
}

type Id = number | string

const toId = (value: unknown): Id | undefined => {
  if (value && typeof value === 'object' && 'id' in value) return (value as { id: Id }).id
  return (value as Id | null | undefined) ?? undefined
}

function slugError(message: string): ValidationError {
  return new ValidationError({ errors: [{ path: 'slug', message }] })
}

async function rootBook(payload: Payload, req: PayloadRequest) {
  const { docs } = await payload.find({
    collection: 'books',
    where: { isRoot: { equals: true } },
    limit: 1,
    depth: 0,
    req,
    overrideAccess: true,
  })
  return docs[0] ?? null
}

/**
 * Keeps page slugs unique: top-level pages share one space per book, position pages
 * have their own, and the root book's top-level pages may not reuse another book's slug.
 */
export function uniquePageSlug(space: 'top-level' | 'position'): CollectionBeforeValidateHook {
  return async ({ data, originalDoc, collection, req, operation }) => {
    const slug: string | undefined = data?.slug ?? originalDoc?.slug
    const bookId = toId(data?.book ?? originalDoc?.book)
    if (!slug || bookId === undefined) return data
    const selfId = operation === 'update' ? originalDoc?.id : undefined
    const { payload } = req

    const slugs: CollectionSlug[] = space === 'top-level' ? TOP_LEVEL_PAGE_COLLECTIONS : [collection.slug as CollectionSlug]
    for (const other of slugs) {
      const excludeSelf = other === collection.slug && selfId !== undefined
      const { totalDocs } = await payload.count({
        collection: other,
        req,
        overrideAccess: true,
        where: {
          book: { equals: bookId },
          slug: { equals: slug },
          ...(excludeSelf ? { id: { not_equals: selfId } } : {}),
        },
      })
      if (totalDocs > 0) {
        const area = space === 'position' ? 'ตำแหน่ง' : 'ระดับบน'
        throw slugError(`slug "${slug}" ซ้ำกับ${COLLECTION_LABELS[other] ?? other}ที่มีอยู่แล้วในสมุดนี้ (พื้นที่${area}) กรุณาใช้ slug อื่น`)
      }
    }

    if (space === 'top-level') {
      const root = await rootBook(payload, req)
      if (root && root.id === bookId) {
        if ((RESERVED_BOOK_SLUGS as readonly string[]).includes(slug)) {
          throw slugError(`slug "${slug}" ถูกระบบสงวนไว้ เพราะหน้าของสมุดหลักไม่มี prefix ใน URL จึงชนกับเส้นทางของระบบ`)
        }
        const { totalDocs } = await payload.count({
          collection: 'books',
          req,
          overrideAccess: true,
          where: { slug: { equals: slug }, id: { not_equals: root.id } },
        })
        if (totalDocs > 0) {
          throw slugError(`slug "${slug}" ซ้ำกับ slug ของสมุดเมนูอื่น เพราะหน้าของสมุดหลักไม่มี prefix ใน URL`)
        }
      }
    }
    return data
  }
}

/** For Books: a non-root book slug may not equal the slug of a top-level page of the root book. */
export const bookSlugNotRootPage: CollectionBeforeValidateHook = async ({ data, originalDoc, req }) => {
  // The root book has no URL prefix, so its own slug never acts as a book prefix.
  if ((data?.isRoot ?? originalDoc?.isRoot) === true) return data
  const slug: string | undefined = data?.slug ?? originalDoc?.slug
  if (!slug) return data
  const { payload } = req
  const root = await rootBook(payload, req)
  if (!root) return data
  for (const collection of TOP_LEVEL_PAGE_COLLECTIONS) {
    const { totalDocs } = await payload.count({
      collection,
      req,
      overrideAccess: true,
      where: { book: { equals: root.id }, slug: { equals: slug } },
    })
    if (totalDocs > 0) {
      throw slugError(`slug "${slug}" ซ้ำกับ${COLLECTION_LABELS[collection] ?? collection}ของสมุดหลัก เพราะหน้าของสมุดหลักไม่มี prefix ใน URL`)
    }
  }
  return data
}
