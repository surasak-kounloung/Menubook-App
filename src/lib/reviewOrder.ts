import { generateKeyBetween, generateNKeysBetween } from 'payload/shared'

/** `req.context[APPEND_REVIEW] === true`: create the review at the end, as Payload does (the import and ordered test seeds). */
export const APPEND_REVIEW = 'appendReview'

/** `req.context[SKIP_REVALIDATE] === true`: a write that is one part of a bigger save, which revalidates once itself. */
export const SKIP_REVALIDATE = 'skipRevalidate'

export type KeyedReview = { id: number; order: string | null }

/** The key of a new review that goes above `firstOfBook`, below the key `before` that precedes it in the whole collection. */
export function topKeyFor(firstOfBook: string, before: string | null): string {
  return generateKeyBetween(before, firstOfBook)
}

/**
 * The keys to write so that the book's reviews (`current`, in their present order) appear in the order of `ids`.
 * Normally the reviews swap the keys they already hold, so only the ones that moved are returned and no other book
 * is touched. When a key is empty or shared, nothing can be reused: every review gets a fresh key after `globalLast`.
 */
export function assignOrderKeys(current: KeyedReview[], ids: number[], globalLast: string | null): KeyedReview[] {
  const known = new Set(current.map((review) => review.id))
  if (ids.length !== known.size || new Set(ids).size !== ids.length || ids.some((id) => !known.has(id))) {
    throw new Error('The ids are not exactly the reviews of the book')
  }

  const keys = current.map((review) => review.order)
  const usable = keys.every((key): key is string => key !== null && key !== '') && new Set(keys).size === keys.length
  const slots = usable ? [...(keys as string[])].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)) : generateNKeysBetween(globalLast, null, ids.length)

  const before = new Map(current.map((review) => [review.id, review.order]))
  return ids.map((id, i) => ({ id, order: slots[i] })).filter((entry) => !usable || before.get(entry.id) !== entry.order)
}
