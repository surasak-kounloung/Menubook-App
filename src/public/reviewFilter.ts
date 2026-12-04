import type { ReviewView } from './types'

export type ReviewQuery = { kind: 'all' } | { kind: 'filter'; categoryIds: string[] } | { kind: 'search'; text: string }

/** Which reviews a query keeps, in their original order. Search is plain text, case-insensitive, over the joined labels. */
export function matchReviews<R extends Pick<ReviewView, 'categoryIds' | 'tags'>>(reviews: R[], query: ReviewQuery): R[] {
  if (query.kind === 'all') return reviews
  if (query.kind === 'filter') {
    const wanted = query.categoryIds
    if (wanted.length === 0) return reviews
    return reviews.filter((review) => review.categoryIds.some((id) => wanted.includes(id)))
  }
  if (query.text === '') return reviews
  const needle = query.text.toLocaleLowerCase()
  return reviews.filter((review) => review.tags.join(' ').toLocaleLowerCase().includes(needle))
}
