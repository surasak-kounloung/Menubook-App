import type { CollectionAfterChangeHook, CollectionBeforeChangeHook } from 'payload'

import { APPEND_REVIEW, SKIP_REVALIDATE, topKeyFor } from '@/lib/reviewOrder'

import { revalidatePublicPages } from './revalidatePublic'

/**
 * A new review goes to the top of its own book (staff see the newest first). Payload alone would append it to the end
 * of the whole collection. The key sits just above the book's first review and below whatever precedes it in the
 * collection, so no other book's key is touched. The import and ordered seeds opt out with APPEND_REVIEW.
 */
export const reviewOnTop: CollectionBeforeChangeHook = async ({ data, operation, req }) => {
  if (operation !== 'create' || data._order || req.context[APPEND_REVIEW] === true || !data.book) return data

  const first = await req.payload.find({
    collection: 'reviews',
    where: { book: { equals: data.book } },
    sort: '_order',
    limit: 1,
    select: { _order: true },
    depth: 0,
    pagination: false,
    req,
  })
  const firstKey = first.docs[0]?._order
  // No review in the book (or no key to go above): Payload appends it.
  if (!firstKey) return data

  const before = await req.payload.find({
    collection: 'reviews',
    where: { _order: { less_than: firstKey } },
    sort: '-_order',
    limit: 1,
    depth: 0,
    pagination: false,
    req,
  })
  data._order = topKeyFor(firstKey, before.docs[0]?._order ?? null)
  return data
}

/** Like the shared hook, except a write that is one part of a bigger save (SKIP_REVALIDATE) leaves it to that save. */
export const revalidateReviewAfterChange: CollectionAfterChangeHook = ({ req }) => {
  if (req.context[SKIP_REVALIDATE] === true) return
  revalidatePublicPages()
}
