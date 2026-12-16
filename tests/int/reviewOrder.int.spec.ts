import type { Payload } from 'payload'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'

import type { Book } from '@/payload-types'
import { assignOrderKeys, topKeyFor } from '@/lib/reviewOrder'

import { makeImage, uploadImage } from '../helpers/images'
import { createBook, getTestPayload, resetDb } from '../helpers/testPayload'

const byId = <T extends { id: number }>(list: T[]): T[] => [...list].sort((a, b) => a.id - b.id)

describe('order keys', () => {
  it('gives the slots of the book to the new order', () => {
    const current = [{ id: 1, order: 'a0' }, { id: 2, order: 'a1' }, { id: 3, order: 'a2' }]
    expect(byId(assignOrderKeys(current, [3, 1, 2], 'z'))).toEqual([{ id: 1, order: 'a1' }, { id: 2, order: 'a2' }, { id: 3, order: 'a0' }])
    // ids[i] takes the i-th key: review 3 is first, so it gets 'a0'
  })

  it('changes only the shifted span when one card moves', () => {
    const current = [1, 2, 3, 4, 5].map((id) => ({ id, order: `a${id - 1}` }))
    expect(byId(assignOrderKeys(current, [1, 2, 4, 3, 5], 'z'))).toEqual([{ id: 3, order: 'a3' }, { id: 4, order: 'a2' }])
  })

  it('returns nothing for an unchanged order', () => {
    const current = [{ id: 1, order: 'a0' }, { id: 2, order: 'a1' }]
    expect(assignOrderKeys(current, [1, 2], 'z')).toEqual([])
  })

  it('renumbers after the global last key when a key is empty or repeated', () => {
    const current = [{ id: 1, order: 'a0' }, { id: 2, order: 'a0' }, { id: 3, order: null }]
    const result = assignOrderKeys(current, [2, 3, 1], 'b50')
    expect(result).toHaveLength(3)
    const keys = [2, 3, 1].map((id) => result.find((r) => r.id === id)!.order!)
    expect(keys[0] > 'b50').toBe(true)
    expect(keys[0] < keys[1] && keys[1] < keys[2]).toBe(true)
  })

  it('throws when the ids are not exactly the reviews of the book', () => {
    const current = [{ id: 1, order: 'a0' }, { id: 2, order: 'a1' }]
    expect(() => assignOrderKeys(current, [1], 'z')).toThrow()
    expect(() => assignOrderKeys(current, [1, 2, 3], 'z')).toThrow()
    expect(() => assignOrderKeys(current, [1, 1], 'z')).toThrow()
    expect(() => assignOrderKeys(current, [1, 3], 'z')).toThrow()
  })

  it('makes a key between the one before and the first of the book', () => {
    const k = topKeyFor('a5', 'a3')
    expect('a3' < k && k < 'a5').toBe(true)
    expect(topKeyFor('a5', null) < 'a5').toBe(true)
  })
})

describe('new reviews', () => {
  let payload: Payload
  let main: Book
  let picolaser: Book
  let card: number

  const create = async (book: Book, append: boolean) =>
    payload.create({
      collection: 'reviews',
      data: { book: book.id, cardImage: card },
      ...(append ? { context: { appendReview: true } } : {}),
    })
  const idsOf = async (book: Book) =>
    (await payload.find({ collection: 'reviews', where: { book: { equals: book.id } }, sort: '_order', pagination: false, depth: 0 })).docs.map((d) => d.id)

  beforeAll(async () => {
    payload = await getTestPayload()
  })

  beforeEach(async () => {
    await resetDb(payload)
    main = await createBook(payload, 'main', { isRoot: true })
    picolaser = await createBook(payload, 'picolaser')
    card = (await uploadImage(payload, 'c.jpg', await makeImage({ width: 700, height: 700, format: 'jpeg' }), 'image/jpeg')).id
  })

  it('puts a new review on top of its own book', async () => {
    const r1 = await create(main, true)
    const r2 = await create(main, true)
    const r3 = await create(main, false)
    expect(await idsOf(main)).toEqual([r3.id, r1.id, r2.id])
  })

  it("does not put it above another book's reviews", async () => {
    const p1 = await create(picolaser, true)
    const m1 = await create(main, true)
    const m2 = await create(main, false)
    const all = (await payload.find({ collection: 'reviews', sort: '_order', pagination: false, depth: 0 })).docs
    expect(all.map((d) => d.id)).toEqual([p1.id, m2.id, m1.id])
    expect(new Set(all.map((d) => d._order)).size).toBe(3)
  })

  it('appends the first review of a book', async () => {
    const p1 = await create(picolaser, true)
    const m1 = await create(main, false)
    expect(m1._order! > p1._order!).toBe(true)
  })

  it('keeps its place when its book changes', async () => {
    const r = await create(main, false)
    const moved = await payload.update({ collection: 'reviews', id: r.id, data: { book: picolaser.id } })
    expect(moved._order).toBe(r._order)
  })

  it('puts a duplicated review on top', async () => {
    const r1 = await create(main, true)
    const r2 = await create(main, true)
    const copy = await payload.duplicate({ collection: 'reviews', id: r2.id })
    expect(await idsOf(main)).toEqual([copy.id, r1.id, r2.id])
  })
})
