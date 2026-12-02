import fs from 'node:fs'
import path from 'node:path'
import type { Payload } from 'payload'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { findMediaUsage } from '@/hooks/deleteGuards'
import type { Book } from '@/payload-types'

import { expectApiError } from '../helpers/expectApiError'
import { makeImage, uploadImage } from '../helpers/images'
import { createBook, getTestPayload, resetDb } from '../helpers/testPayload'

let payload: Payload
let main: Book

const THAI = /[฀-๿]/

describe('delete guards', () => {
  beforeAll(async () => {
    payload = await getTestPayload()
  })

  beforeEach(async () => {
    await resetDb(payload)
    main = await createBook(payload, 'main', { isRoot: true })
  })

  it('refuses to delete an image used by an English-only slide and names where it is used', async () => {
    const used = await uploadImage(payload, 'used.webp', await makeImage({ width: 1200, height: 1920, format: 'webp' }), 'image/webp')
    const page = await payload.create({ collection: 'slide-pages', data: { book: main.id, slug: 'promotion', locales: ['th', 'en', 'cn'] } })
    await payload.update({ collection: 'slide-pages', id: page.id, locale: 'en', data: { slides: [{ image: used.id }] } })
    await expect(payload.delete({ collection: 'media', id: used.id })).rejects.toThrow(/promotion/)
    expect(await findMediaUsage(payload, used.id)).toHaveLength(1)
  })

  it('reports the English-only slide as a Thai APIError 400 with the usage text', async () => {
    const used = await uploadImage(payload, 'used.webp', await makeImage({ width: 1200, height: 1920, format: 'webp' }), 'image/webp')
    const page = await payload.create({ collection: 'slide-pages', data: { book: main.id, slug: 'promotion', locales: ['th', 'en', 'cn'] } })
    await payload.update({ collection: 'slide-pages', id: page.id, locale: 'en', data: { slides: [{ image: used.id }] } })
    const error = await expectApiError(payload.delete({ collection: 'media', id: used.id }), 400, 'หน้าสไลด์ promotion (en)')
    expect(error.message).toMatch(THAI)
    expect(error.message).toContain('ยังถูกใช้')
    expect(await findMediaUsage(payload, used.id)).toEqual(['หน้าสไลด์ promotion (en)'])
  })

  it('reports an image used by two different documents with two usage entries', async () => {
    const used = await uploadImage(payload, 'two.jpg', await makeImage({ width: 800, height: 800, format: 'jpeg' }), 'image/jpeg')
    await payload.create({ collection: 'position-pages', data: { book: main.id, slug: 'armpits', locales: ['th', 'en', 'cn'], image: used.id } })
    await payload.updateGlobal({ slug: 'site-settings', data: { siteUrl: 'https://x.test', logo: used.id } })
    const usage = await findMediaUsage(payload, used.id)
    expect(usage).toHaveLength(2)
    expect(usage.some((u) => u.includes('armpits'))).toBe(true)
  })

  it.each(['review', 'position', 'book', 'settings'])('refuses to delete an image used by a %s', async (kind) => {
    const used = await uploadImage(payload, 'u.jpg', await makeImage({ width: 800, height: 800, format: 'jpeg' }), 'image/jpeg')
    if (kind === 'review') await payload.create({ collection: 'reviews', data: { book: main.id, cardImage: used.id } })
    if (kind === 'position') await payload.create({ collection: 'position-pages', data: { book: main.id, slug: 'armpits', locales: ['th', 'en', 'cn'], image: used.id } })
    if (kind === 'book') await payload.update({ collection: 'books', id: main.id, data: { home: { background: used.id } } })
    if (kind === 'settings') await payload.updateGlobal({ slug: 'site-settings', data: { siteUrl: 'https://x.test', logo: used.id } })
    await expectApiError(payload.delete({ collection: 'media', id: used.id }), 400, 'ยังถูกใช้')
  })

  it('deletes an unused image and removes its files', async () => {
    const free = await uploadImage(payload, 'free.jpg', await makeImage({ width: 2400, height: 2400, format: 'jpeg' }), 'image/jpeg')
    await payload.delete({ collection: 'media', id: free.id })
    expect(fs.existsSync(path.join(path.resolve(process.env.MEDIA_DIR!), free.filename!))).toBe(false)
  })

  it('refuses to delete a book that still has pages, reviews or categories', async () => {
    const book = await createBook(payload, 'coolyag')
    const page = await payload.create({ collection: 'position-pages', data: { book: book.id, slug: 'armpits', locales: ['th', 'en', 'cn'] } })
    const error = await expectApiError(payload.delete({ collection: 'books', id: book.id }), 400, 'หน้าตำแหน่ง')
    expect(error.message).toMatch(THAI)
    await payload.delete({ collection: 'position-pages', id: page.id })
    await payload.delete({ collection: 'books', id: book.id })
  })

  it('refuses to delete a category used by a review or a filter group', async () => {
    const card = await uploadImage(payload, 'c.jpg', await makeImage({ width: 700, height: 700, format: 'jpeg' }), 'image/jpeg')
    const cat = await payload.create({ collection: 'review-categories', data: { book: main.id, code: 'vitamin', label: 'ดริปวิตามิน' } })
    const review = await payload.create({ collection: 'reviews', data: { book: main.id, cardImage: card.id, categories: [cat.id] } })
    const error = await expectApiError(payload.delete({ collection: 'review-categories', id: cat.id }), 400, 'รีวิว')
    expect(error.message).toMatch(THAI)
    await payload.delete({ collection: 'reviews', id: review.id })
    await payload.delete({ collection: 'review-categories', id: cat.id })
  })

  it('refuses to delete a category used only by a filter group of a review page', async () => {
    const cat = await payload.create({ collection: 'review-categories', data: { book: main.id, code: 'filler', label: 'ฟิลเลอร์' } })
    const page = await payload.create({
      collection: 'review-pages',
      data: { book: main.id, slug: 'reviews', locales: ['th', 'en', 'cn'], filterGroups: [{ categories: [cat.id], twoColumn: false }] },
    })
    await expectApiError(payload.delete({ collection: 'review-categories', id: cat.id }), 400, 'หน้ารีวิว')
    await payload.delete({ collection: 'review-pages', id: page.id })
    await payload.delete({ collection: 'review-categories', id: cat.id })
  })

  it('lets a bulk wipe skip the guards', async () => {
    const used = await uploadImage(payload, 'w.jpg', await makeImage({ width: 800, height: 800, format: 'jpeg' }), 'image/jpeg')
    await payload.create({ collection: 'reviews', data: { book: main.id, cardImage: used.id } })
    await resetDb(payload)
    expect((await payload.count({ collection: 'media' })).totalDocs).toBe(0)
  })
})
