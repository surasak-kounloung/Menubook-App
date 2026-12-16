import type { Payload, PayloadRequest } from 'payload'

import type { KeyedReview } from '@/lib/reviewOrder'

/**
 * The reviews of a book in their current order (by key, then id for equal or empty keys). The one definition of
 * "the book's current order", for the page and for the save endpoint alike.
 */
export async function currentBookOrder(payload: Payload, bookId: number, req?: PayloadRequest): Promise<KeyedReview[]> {
  const { docs } = await payload.find({
    collection: 'reviews',
    where: { book: { equals: bookId } },
    sort: ['_order', 'id'],
    select: { _order: true },
    depth: 0,
    pagination: false,
    req,
  })
  return docs.map((doc) => ({ id: doc.id, order: doc._order ?? null }))
}
