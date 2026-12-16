import type { Payload } from 'payload'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'

import type { Book } from '@/payload-types'

import { expectFieldError } from '../helpers/expectSlugError'
import { makeImage, uploadImage } from '../helpers/images'
import { createBook, getTestPayload, resetDb } from '../helpers/testPayload'

let payload: Payload
let main: Book

const THAI = /[฀-๿]/

describe('reviews, review categories and review pages', () => {
  beforeAll(async () => {
    payload = await getTestPayload()
  })

  beforeEach(async () => {
    await resetDb(payload)
    main = await createBook(payload, 'main', { isRoot: true })
  })

  it('rejects a duplicate category code in the same book', async () => {
    await payload.create({ collection: 'review-categories', data: { book: main.id, code: 'filler-undereye', label: 'ฟิลเลอร์ใต้ตา' } })
    await expect(payload.create({ collection: 'review-categories', data: { book: main.id, code: 'filler-undereye', label: 'ซ้ำ' } })).rejects.toThrow()
    const other = await createBook(payload, 'picolaser')
    await payload.create({ collection: 'review-categories', data: { book: other.id, code: 'filler-undereye', label: 'ได้' } })
  })

  it('rejects a duplicate category code with a Thai validation error on the field code', async () => {
    const first = await payload.create({ collection: 'review-categories', data: { book: main.id, code: 'filler-undereye', label: 'ฟิลเลอร์ใต้ตา' } })
    const error = await expectFieldError(
      payload.create({ collection: 'review-categories', data: { book: main.id, code: 'filler-undereye', label: 'ซ้ำ' } }),
      'code',
      'ถูกใช้แล้วในสมุดนี้',
    )
    expect(error.message).toMatch(/^[฀-๿]/)
    // saving the same document again must not trip over itself
    await payload.update({ collection: 'review-categories', id: first.id, data: { label: 'ใหม่' } })
  })

  it('stores tags per language and falls back to Thai for a missing popup image', async () => {
    const card = await uploadImage(payload, 'card.jpg', await makeImage({ width: 1040, height: 1040, format: 'jpeg' }), 'image/jpeg')
    const popTh = await uploadImage(payload, 'pop-th.jpg', await makeImage({ width: 1040, height: 1040, format: 'jpeg', seed: 2 }), 'image/jpeg')
    const popCn = await uploadImage(payload, 'pop-cn.jpg', await makeImage({ width: 1040, height: 1040, format: 'jpeg', seed: 3 }), 'image/jpeg')
    const cat = await payload.create({ collection: 'review-categories', data: { book: main.id, code: 'vitamin', label: 'ดริปวิตามิน' } })
    const review = await payload.create({ collection: 'reviews', locale: 'th', data: { book: main.id, categories: [cat.id], cardImage: card.id, popupImage: popTh.id, tags: [{ text: 'ดริปวิตามิน' }], alt: 'รีวิว ดริปวิตามิน' } })
    await payload.update({ collection: 'reviews', id: review.id, locale: 'cn', data: { popupImage: popCn.id, tags: [{ text: '美白维生素点滴' }] } })
    const read = (locale: 'th' | 'en' | 'cn') => payload.findByID({ collection: 'reviews', id: review.id, locale, depth: 0 })
    expect((await read('th')).tags![0].text).toBe('ดริปวิตามิน')
    expect((await read('cn')).tags![0].text).toBe('美白维生素点滴')
    expect((await read('cn')).popupImage).toBe(popCn.id)
    expect((await read('en')).popupImage).toBe(popTh.id)
    expect((await read('th')).showIn).toEqual(['th', 'en', 'cn'])
  })

  it('keeps the languages a review shows in, the same whatever language is edited, and none hides it everywhere', async () => {
    const card = await uploadImage(payload, 'card.jpg', await makeImage({ width: 700, height: 700, format: 'jpeg' }), 'image/jpeg')
    const some = await payload.create({ collection: 'reviews', locale: 'th', data: { book: main.id, cardImage: card.id, showIn: ['th', 'cn'] } })
    await payload.update({ collection: 'reviews', id: some.id, locale: 'en', data: { alt: 'English alt' } })
    const none = await payload.create({ collection: 'reviews', locale: 'th', data: { book: main.id, cardImage: card.id, showIn: [] } })
    for (const locale of ['th', 'en', 'cn'] as const) {
      expect((await payload.findByID({ collection: 'reviews', id: some.id, locale, depth: 0 })).showIn).toEqual(['th', 'cn'])
      expect((await payload.findByID({ collection: 'reviews', id: none.id, locale, depth: 0 })).showIn).toEqual([])
    }
  })

  it('returns reviews in the order they were added', async () => {
    const card = await uploadImage(payload, 'c.jpg', await makeImage({ width: 700, height: 700, format: 'jpeg' }), 'image/jpeg')
    const ids: Array<number | string> = []
    for (const alt of ['one', 'two', 'three']) ids.push((await payload.create({ collection: 'reviews', data: { book: main.id, cardImage: card.id, alt } })).id)
    const found = await payload.find({ collection: 'reviews', sort: '_order' })
    expect(found.docs.map((d) => d.id)).toEqual(ids)
  })

  it('stores filter groups with ordered categories', async () => {
    const a = await payload.create({ collection: 'review-categories', data: { book: main.id, code: 'filler-chin', label: 'ฟิลเลอร์คาง' } })
    const b = await payload.create({ collection: 'review-categories', data: { book: main.id, code: 'filler-lip', label: 'ฟิลเลอร์ปาก' } })
    const page = await payload.create({ collection: 'review-pages', locale: 'th', data: { book: main.id, slug: 'reviews', locales: ['th', 'en', 'cn'], heading: 'รีวิว จากผู้รับบริการจริง', filterGroups: [{ label: 'โปรแกรมฉีดฟิลเลอร์', twoColumn: true, categories: [b.id, a.id] }] } })
    const read = await payload.findByID({ collection: 'review-pages', id: page.id, depth: 0 })
    expect(read.filterGroups![0].categories).toEqual([b.id, a.id])
    expect(read.filterGroups![0].twoColumn).toBe(true)
  })

  it('rejects a category of another book in a review and in a filter group', async () => {
    const other = await createBook(payload, 'picolaser')
    const foreign = await payload.create({ collection: 'review-categories', data: { book: other.id, code: 'laser', label: 'เลเซอร์' } })
    const own = await payload.create({ collection: 'review-categories', data: { book: main.id, code: 'filler', label: 'ฟิลเลอร์' } })
    const card = await uploadImage(payload, 'c.jpg', await makeImage({ width: 700, height: 700, format: 'jpeg' }), 'image/jpeg')
    await expectFieldError(payload.create({ collection: 'reviews', data: { book: main.id, cardImage: card.id, categories: [foreign.id] } }), 'categories', THAI)
    await expectFieldError(
      payload.create({ collection: 'review-pages', data: { book: main.id, slug: 'reviews', locales: ['th', 'en', 'cn'], filterGroups: [{ categories: [own.id, foreign.id], twoColumn: false }] } }),
      'filterGroups.0.categories',
      THAI,
    )
    const review = await payload.create({ collection: 'reviews', data: { book: main.id, cardImage: card.id, categories: [own.id] } })
    expect(review.categories).toHaveLength(1)
  })

  it('shares the top-level slug space with slide pages and can be a link target', async () => {
    await payload.create({ collection: 'slide-pages', data: { book: main.id, slug: 'promotion', locales: ['th', 'en', 'cn'] } })
    await expect(payload.create({ collection: 'review-pages', data: { book: main.id, slug: 'promotion', locales: ['th', 'en', 'cn'] } })).rejects.toThrow()
    const page = await payload.create({ collection: 'review-pages', data: { book: main.id, slug: 'reviews', locales: ['th', 'en', 'cn'] } })
    const book = await payload.update({ collection: 'books', id: main.id, data: { nav: [{ label: 'รีวิว', link: { type: 'internal', page: { relationTo: 'review-pages', value: page.id } } }] } })
    expect(book.nav).toHaveLength(1)
  })
})
