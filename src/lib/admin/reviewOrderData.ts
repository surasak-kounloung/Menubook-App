import type { Payload, PayloadRequest } from 'payload'

import { pickImage } from '@/lib/mediaUrl'
import type { KeyedReview } from '@/lib/reviewOrder'
import { LOCALES, type Locale } from '@/lib/urls'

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

/** A book tab of the review order page: "<name> · <count>". */
export type ReviewOrderTab = { id: number; name: string; count: number }

/** One review card: `tags` are its Thai tags joined by " / ", `showIn` its languages in the order of LOCALES. */
export type ReviewOrderCardData = { id: number; thumbUrl: string | null; tags: string; showIn: Locale[] }

export type ReviewOrderPageData = { tabs: ReviewOrderTab[]; bookId: number | null; cards: ReviewOrderCardData[] }

/**
 * What the review order page shows: a tab for every book with at least one review (the root book first, then by
 * name), the book of `bookParam` (`?book=`) when it is one of them or else the first, and that book's cards in its
 * current order. The tags are always Thai: the order is the same in every language. The user's own access rules apply.
 */
export async function loadReviewOrderPage(payload: Payload, bookParam: string | undefined, req: PayloadRequest): Promise<ReviewOrderPageData> {
  const { docs: all } = await payload.find({
    collection: 'reviews',
    select: { book: true },
    depth: 0,
    pagination: false,
    overrideAccess: false,
    req,
  })
  const counts = new Map<number, number>()
  for (const review of all) {
    const bookId = typeof review.book === 'object' ? review.book.id : review.book
    counts.set(bookId, (counts.get(bookId) ?? 0) + 1)
  }
  if (counts.size === 0) return { tabs: [], bookId: null, cards: [] }

  const { docs: books } = await payload.find({
    collection: 'books',
    where: { id: { in: [...counts.keys()] } },
    sort: 'name',
    select: { name: true, isRoot: true },
    depth: 0,
    pagination: false,
    overrideAccess: false,
    req,
  })
  // The sort is stable: the books stay in name order behind the root book.
  const tabs = [...books]
    .sort((a, b) => Number(Boolean(b.isRoot)) - Number(Boolean(a.isRoot)))
    .map((book) => ({ id: book.id, name: book.name, count: counts.get(book.id) ?? 0 }))
  const bookId = tabs.find((tab) => String(tab.id) === bookParam)?.id ?? tabs[0].id

  const order = await currentBookOrder(payload, bookId, req)
  const { docs: reviews } = await payload.find({
    collection: 'reviews',
    where: { id: { in: order.map((review) => review.id) } },
    select: { cardImage: true, tags: true, showIn: true },
    locale: 'th',
    depth: 1,
    pagination: false,
    overrideAccess: false,
    req,
  })
  const byId = new Map(reviews.map((review) => [review.id, review]))
  const cards = order.flatMap(({ id }): ReviewOrderCardData[] => {
    const review = byId.get(id)
    if (!review) return []
    const showIn = review.showIn ?? []
    return [
      {
        id,
        thumbUrl: pickImage(review.cardImage, 'thumb')?.url ?? null,
        tags: (review.tags ?? []).map((tag) => tag.text).join(' / '),
        showIn: LOCALES.filter((code) => showIn.includes(code)),
      },
    ]
  })
  return { tabs, bookId, cards }
}
