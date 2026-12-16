import { commitTransaction, initTransaction, killTransaction, type Endpoint, type PayloadRequest } from 'payload'

import { revalidatePublicPages } from '@/hooks/revalidatePublic'
import { currentBookOrder } from '@/lib/admin/reviewOrderData'
import { assignOrderKeys, SKIP_REVALIDATE } from '@/lib/reviewOrder'

/** `loaded` is the id order the page loaded, to notice a change made elsewhere while the user was arranging. */
export type ReviewOrderBody = { book: number; ids: number[]; loaded: number[]; force?: boolean }

export type ReviewOrderResult =
  | { status: 200; ids: number[] }
  | { status: 400 | 403; message: string }
  | { status: 409; code: 'set-changed' | 'order-changed'; message: string }

const isIntegers = (value: unknown): value is number[] => Array.isArray(value) && value.every((item) => Number.isInteger(item))

function parseBody(body: unknown): ReviewOrderBody | null {
  if (typeof body !== 'object' || body === null) return null
  const { book, ids, loaded, force } = body as Record<string, unknown>
  if (!Number.isInteger(book) || !isIntegers(ids) || !isIntegers(loaded)) return null
  if (force !== undefined && typeof force !== 'boolean') return null
  return { book: book as number, ids, loaded, force }
}

const sameList = (a: number[], b: number[]) => a.length === b.length && a.every((id, i) => id === b[i])

// The app runs as one Node process, so an in-process lock is enough to keep two saves of a book from interleaving.
const tails = new Map<number, Promise<unknown>>()

async function withBookLock<T>(book: number, work: () => Promise<T>): Promise<T> {
  const previous = tails.get(book) ?? Promise.resolve()
  const run = previous.then(work, work)
  const tail = run.catch(() => undefined)
  tails.set(book, tail)
  try {
    return await run
  } finally {
    // Drop the entry once nobody queued behind this save.
    if (tails.get(book) === tail) tails.delete(book)
  }
}

/**
 * Saves the order of one book's reviews in one transaction. Only the keys the book already holds are swapped, so
 * another book's keys are never written (see assignOrderKeys). The public pages are revalidated once, after the commit.
 */
export async function saveReviewOrder(req: PayloadRequest, body: unknown): Promise<ReviewOrderResult> {
  if (!req.user) return { status: 403, message: 'ต้องเข้าสู่ระบบ' }
  const parsed = parseBody(body)
  if (!parsed) return { status: 400, message: 'ข้อมูลไม่ถูกต้อง' }
  return withBookLock(parsed.book, () => saveBook(req, parsed))
}

async function saveBook(req: PayloadRequest, { book, ids, loaded, force }: ReviewOrderBody): Promise<ReviewOrderResult> {

  const current = await currentBookOrder(req.payload, book, req)
  const currentIds = current.map((review) => review.id)
  // Even a forced save needs the same set of reviews: a review added or removed elsewhere changes what is being arranged.
  if (ids.length !== currentIds.length || new Set(ids).size !== ids.length || !ids.every((id) => currentIds.includes(id))) {
    return { status: 409, code: 'set-changed', message: 'มีรีวิวถูกเพิ่มหรือลบระหว่างจัดลำดับ กรุณาโหลดลำดับล่าสุด' }
  }
  if (!force && !sameList(currentIds, loaded)) {
    return { status: 409, code: 'order-changed', message: 'ลำดับรีวิวของสมุดนี้ถูกเปลี่ยนจากที่อื่นระหว่างที่คุณจัด' }
  }

  const last = await req.payload.find({
    collection: 'reviews',
    where: { _order: { exists: true } },
    sort: '-_order',
    limit: 1,
    select: { _order: true },
    depth: 0,
    pagination: false,
    req,
  })
  const changes = assignOrderKeys(current, ids, last.docs[0]?._order ?? null)

  const started = await initTransaction(req)
  try {
    for (const { id, order } of changes) {
      await req.payload.update({ collection: 'reviews', id, data: { _order: order }, req, depth: 0, context: { [SKIP_REVALIDATE]: true } })
    }
    if (started) await commitTransaction(req)
  } catch (error) {
    if (started) await killTransaction(req)
    throw error
  }
  if (changes.length > 0) revalidatePublicPages()
  return { status: 200, ids }
}

/** POST /api/reviews/order: the back office page saves the arranged order of one book. */
export const reviewOrderEndpoint: Endpoint = {
  path: '/order',
  method: 'post',
  handler: async (req) => {
    const body = await req.json?.().catch(() => null)
    const result = await saveReviewOrder(req, body)
    return Response.json(result, { status: result.status })
  },
}
