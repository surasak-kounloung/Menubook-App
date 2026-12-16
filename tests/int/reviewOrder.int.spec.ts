import { createLocalReq, type Payload } from 'payload'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Book } from '@/payload-types'
import { saveReviewOrder } from '@/endpoints/reviewOrder'
import { currentBookOrder, loadReviewOrderPage } from '@/lib/admin/reviewOrderData'
import { APPEND_REVIEW, assignOrderKeys, topKeyFor } from '@/lib/reviewOrder'
import { loadPageView } from '@/public/pageView'

import { makeImage, uploadImage } from '../helpers/images'
import { createBook, createUser, getTestPayload, resetDb } from '../helpers/testPayload'

const byId = <T extends { id: number }>(list: T[]): T[] => [...list].sort((a, b) => a.id - b.id)

describe('order keys', () => {
  it('gives the slots of the book to the new order', () => {
    const current = [{ id: 1, order: 'a0' }, { id: 2, order: 'a1' }, { id: 3, order: 'a2' }]
    expect(byId(assignOrderKeys(current, [3, 1, 2], 'z'))).toEqual([{ id: 1, order: 'a1' }, { id: 2, order: 'a2' }, { id: 3, order: 'a0' }])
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
      ...(append ? { context: { [APPEND_REVIEW]: true } } : {}),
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

  it('puts a new review below a key it shares with another book', async () => {
    const p1 = await create(picolaser, true)
    const m1 = await create(main, true)
    const shared = await payload.update({ collection: 'reviews', id: p1.id, data: { _order: m1._order } })
    const m2 = await create(main, false)

    expect(shared._order).toBe(m1._order)
    expect(m2._order! < m1._order!).toBe(true)
    expect(m2._order).not.toBe(shared._order)
    const all = (await payload.find({ collection: 'reviews', pagination: false, depth: 0 })).docs
    // Only the deliberate tie of p1 and m1 repeats.
    expect(all).toHaveLength(3)
    expect(new Set(all.map((d) => d._order)).size).toBe(2)
    expect((await currentBookOrder(payload, main.id)).map((r) => r.id)[0]).toBe(m2.id)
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

describe('saving a book order', () => {
  let payload: Payload
  let main: Book
  let picolaser: Book
  let card: number

  const create = async (book: Book) =>
    (await payload.create({ collection: 'reviews', data: { book: book.id, cardImage: card }, context: { [APPEND_REVIEW]: true } })).id
  const idsOf = async (book: Book) => (await currentBookOrder(payload, book.id)).map((r) => r.id)
  const keysOf = async () =>
    Object.fromEntries((await payload.find({ collection: 'reviews', pagination: false, depth: 0 })).docs.map((d) => [d.id, d._order]))
  // A fresh request per save: a request keeps its transaction state.
  const save = async (body: unknown, withUser = true) => {
    const user = withUser ? await createUser(payload, 'editor') : undefined
    return saveReviewOrder(await createLocalReq({ user }, payload), body)
  }
  const seedMain = async (count: number) => {
    const ids: number[] = []
    for (let i = 0; i < count; i++) ids.push(await create(main))
    return ids
  }

  beforeAll(async () => {
    payload = await getTestPayload()
  })

  beforeEach(async () => {
    await resetDb(payload)
    main = await createBook(payload, 'main', { isRoot: true })
    picolaser = await createBook(payload, 'picolaser')
    card = (await uploadImage(payload, 'c.jpg', await makeImage({ width: 700, height: 700, format: 'jpeg' }), 'image/jpeg')).id
  })

  it('saves the new order of a book and the public page follows it', async () => {
    await payload.create({ collection: 'review-pages', locale: 'th', data: { book: main.id, slug: 'reviews', locales: ['th', 'en', 'cn'], heading: 'รีวิว' } })
    const ids = await seedMain(4)
    const reversed = [...ids].reverse()

    expect(await save({ book: main.id, ids: reversed, loaded: ids })).toEqual({ status: 200, ids: reversed })
    expect(await idsOf(main)).toEqual(reversed)

    for (const path of [['reviews'], ['en', 'reviews'], ['cn', 'reviews']]) {
      const view = await loadPageView(payload, path)
      if (view?.type !== 'reviews') throw new Error(`no reviews page at ${path.join('/')}`)
      expect(view.reviews.map((r) => Number(r.id))).toEqual(reversed)
    }
  })

  it("keeps another book's keys when its reviews sit between this book's", async () => {
    const m1 = await create(main)
    await create(picolaser)
    const m2 = await create(main)
    await create(picolaser)
    const before = await keysOf()

    expect(await save({ book: main.id, ids: [m2, m1], loaded: [m1, m2] })).toMatchObject({ status: 200 })

    const after = await keysOf()
    for (const review of (await payload.find({ collection: 'reviews', where: { book: { equals: picolaser.id } }, depth: 0 })).docs) {
      expect(after[review.id]).toBe(before[review.id])
    }
    expect(await idsOf(main)).toEqual([m2, m1])
  })

  it("refuses an id set that is not the book's, even when forced", async () => {
    const [a, b, c] = await seedMain(3)
    const other = await create(picolaser)
    const before = await keysOf()
    const bodies = [
      { book: main.id, ids: [a, b], loaded: [a, b, c] },
      { book: main.id, ids: [a, b, c, other], loaded: [a, b, c] },
      { book: main.id, ids: [a, a, b], loaded: [a, b, c] },
      { book: main.id, ids: [a, b, 999999], loaded: [a, b, c] },
    ]
    for (const body of bodies) {
      expect(await save({ ...body, force: true })).toMatchObject({ status: 409, code: 'set-changed' })
    }
    expect(await keysOf()).toEqual(before)
  })

  it('refuses an order changed since loading, then saves when forced', async () => {
    const ids = await seedMain(3)
    const [a, b, c] = ids
    expect(await save({ book: main.id, ids: [c, b, a], loaded: ids })).toMatchObject({ status: 200 })
    const before = await keysOf()

    const mine = { book: main.id, ids: [b, a, c], loaded: ids }
    expect(await save(mine)).toMatchObject({ status: 409, code: 'order-changed' })
    expect(await keysOf()).toEqual(before)

    expect(await save({ ...mine, force: true })).toEqual({ status: 200, ids: [b, a, c] })
    expect(await idsOf(main)).toEqual([b, a, c])
  })

  it('saves a book whose keys repeat', async () => {
    const [a, b, c] = await seedMain(3)
    const p = await create(picolaser)
    await payload.update({ collection: 'reviews', id: a, data: { _order: 'a0' } })
    await payload.update({ collection: 'reviews', id: b, data: { _order: 'a0' } })
    const pico = (await keysOf())[p]

    const loaded = await idsOf(main)
    const wanted = [c, b, a]
    expect(await save({ book: main.id, ids: wanted, loaded })).toEqual({ status: 200, ids: wanted })

    const order = await currentBookOrder(payload, main.id)
    expect(order.map((r) => r.id)).toEqual(wanted)
    expect(new Set(order.map((r) => r.order)).size).toBe(3)
    expect((await keysOf())[p]).toBe(pico)
  })

  it('refuses the second of two simultaneous saves of a book', async () => {
    const ids = await seedMain(4)
    const [a, b, c, d] = ids
    const user = await createUser(payload, 'editor')
    const run = async (order: number[]) => saveReviewOrder(await createLocalReq({ user }, payload), { book: main.id, ids: order, loaded: ids })

    const results = await Promise.all([run([d, c, b, a]), run([b, a, d, c])])

    const won = results.filter((r) => r.status === 200)
    expect(won).toHaveLength(1)
    expect(results.filter((r) => r.status === 409)).toEqual([expect.objectContaining({ code: 'order-changed' })])
    expect(await idsOf(main)).toEqual((won[0] as { ids: number[] }).ids)
    const order = await currentBookOrder(payload, main.id)
    expect(new Set(order.map((r) => r.order)).size).toBe(4)
  })

  it('refuses a request without a user', async () => {
    const ids = await seedMain(2)
    expect(await save({ book: main.id, ids: [...ids].reverse(), loaded: ids }, false)).toMatchObject({ status: 403, message: 'ต้องเข้าสู่ระบบ' })
  })

  it('refuses a malformed body', async () => {
    for (const body of [null, { book: 'x' }, { book: 1, ids: [1.5], loaded: [] }]) {
      expect(await save(body)).toMatchObject({ status: 400, message: 'ข้อมูลไม่ถูกต้อง' })
    }
  })

  it('writes nothing when one write fails', async () => {
    const ids = await seedMain(4)
    const before = await keysOf()
    const update = payload.update.bind(payload)
    let calls = 0
    const spy = vi.spyOn(payload, 'update').mockImplementation(((args: Parameters<typeof update>[0]) => {
      calls += 1
      return calls === 2 ? Promise.reject(new Error('boom')) : update(args)
    }) as typeof payload.update)
    try {
      await expect(save({ book: main.id, ids: [...ids].reverse(), loaded: ids })).rejects.toThrow('boom')
    } finally {
      spy.mockRestore()
    }
    expect(calls).toBeGreaterThanOrEqual(2)
    expect(await keysOf()).toEqual(before)
  })
})

describe('the review order page data', () => {
  let payload: Payload
  let card: number

  const add = async (book: Book, data: { tags?: string[]; showIn?: ('th' | 'en' | 'cn')[] } = {}) =>
    (
      await payload.create({
        collection: 'reviews',
        locale: 'th',
        data: {
          book: book.id,
          cardImage: card,
          ...(data.tags ? { tags: data.tags.map((text) => ({ text })) } : {}),
          ...(data.showIn ? { showIn: data.showIn } : {}),
        },
        context: { [APPEND_REVIEW]: true },
      })
    ).id
  const load = async (book?: string) => {
    const user = await createUser(payload, 'editor')
    return loadReviewOrderPage(payload, book, await createLocalReq({ user }, payload))
  }

  beforeAll(async () => {
    payload = await getTestPayload()
  })

  beforeEach(async () => {
    await resetDb(payload)
    card = (await uploadImage(payload, 'c.jpg', await makeImage({ width: 700, height: 700, format: 'jpeg' }), 'image/jpeg')).id
  })

  it('lists the books with reviews, the root book first, then by name', async () => {
    const zeta = await createBook(payload, 'zeta', { isRoot: true })
    const beta = await createBook(payload, 'beta')
    const alpha = await createBook(payload, 'alpha')
    await createBook(payload, 'empty')
    await add(beta)
    await add(alpha)
    await add(zeta)
    await add(zeta)

    const data = await load()
    expect(data.tabs).toEqual([
      { id: zeta.id, name: 'zeta', count: 2 },
      { id: alpha.id, name: 'alpha', count: 1 },
      { id: beta.id, name: 'beta', count: 1 },
    ])
    expect(data.bookId).toBe(zeta.id)
    expect((await load(String(beta.id))).bookId).toBe(beta.id)
    expect((await load('999999')).bookId).toBe(zeta.id)
    expect((await load('abc')).bookId).toBe(zeta.id)
  })

  it('gives the cards of the book in its current order, with the Thai tags and the languages', async () => {
    const main = await createBook(payload, 'main', { isRoot: true })
    const a = await add(main, { tags: ['ฟิลเลอร์ใต้ตา', 'ฟิลเลอร์ร่องแก้ม'] })
    const b = await add(main, { showIn: [] })
    const c = await add(main, { showIn: ['cn', 'th'] })
    await payload.update({ collection: 'reviews', id: a, locale: 'en', data: { tags: [{ text: 'Under-eye filler' }] } })
    // c moves above a: the order is no longer the order of creation.
    const [first] = await currentBookOrder(payload, main.id)
    await payload.update({ collection: 'reviews', id: c, data: { _order: topKeyFor(first.order!, null) } })

    const { cards } = await load()
    expect(cards.map((entry) => entry.id)).toEqual([c, a, b])
    const byCard = Object.fromEntries(cards.map((entry) => [entry.id, entry]))
    expect(byCard[a]).toMatchObject({ tags: 'ฟิลเลอร์ใต้ตา / ฟิลเลอร์ร่องแก้ม', showIn: ['th', 'en', 'cn'] })
    expect(byCard[a].thumbUrl).toMatch(/^\/media\/.+/)
    expect(byCard[b]).toMatchObject({ tags: '', showIn: [] })
    expect(byCard[c].showIn).toEqual(['th', 'cn'])
  })

  it('has no tabs and no book when there is no review', async () => {
    await createBook(payload, 'main', { isRoot: true })
    expect(await load()).toEqual({ tabs: [], bookId: null, cards: [] })
  })
})
