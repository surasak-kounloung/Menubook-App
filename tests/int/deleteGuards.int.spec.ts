import fs from 'node:fs'
import path from 'node:path'
import { createLocalReq, type CollectionSlug, type FlattenedField, type Payload } from 'payload'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { PAGE_COLLECTIONS } from '@/fields/link'
import { BOOK_REFERRERS, findLinkUsage, findMediaUsage, LINK_USES, MEDIA_USES, type Use } from '@/hooks/deleteGuards'
import { mediaFilePath } from '@/lib/mediaFolder'
import type { Book } from '@/payload-types'

import { dataAt, walkFields } from '../helpers/configFields'
import { expectApiError } from '../helpers/expectApiError'
import { makeImage, uploadImage } from '../helpers/images'
import { createBook, getTestPayload, resetDb } from '../helpers/testPayload'

let payload: Payload
let main: Book

const THAI = /[฀-๿]/
const ALL: ('th' | 'en' | 'cn')[] = ['th', 'en', 'cn']

const image = async (seed = 0) => uploadImage(payload, 'u.jpg', await makeImage({ width: 800, height: 800, format: 'jpeg', seed }), 'image/jpeg')
const hotspotTo = (relationTo: 'position-pages' | 'books', value: number) => ({
  link: { type: 'internal' as const, page: { relationTo, value } },
  x: 0,
  y: 0,
  width: 10,
  height: 10,
})
// Collection and global slugs are only known at run time here, so the data is typed at the call.
const createIn = (collection: CollectionSlug, data: Record<string, unknown>) => payload.create({ collection, data } as unknown as Parameters<Payload['create']>[0])
const fieldsOf = (use: Use): FlattenedField[] =>
  'global' in use ? (payload.globals.config.find((g) => g.slug === use.global)?.flattenedFields ?? []) : payload.collections[use.collection].config.flattenedFields
const nameOf = (use: Use) => `${'global' in use ? use.global : use.collection} ${use.path.join('.')}`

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
    const error = await expectApiError(payload.delete({ collection: 'media', id: used.id }), 400, 'หน้าสไลด์ promotion : สไลด์ (en)')
    expect(error.message).toMatch(THAI)
    expect(error.message).toContain('ยังถูกใช้')
    expect(await findMediaUsage(payload, used.id)).toEqual(['หน้าสไลด์ promotion : สไลด์ (en)'])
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
    const file = mediaFilePath(path.resolve(process.env.MEDIA_DIR!), free.prefix, free.filename!)!
    expect(fs.existsSync(file)).toBe(true)
    await payload.delete({ collection: 'media', id: free.id })
    expect(fs.existsSync(file)).toBe(false)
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

  it('names the field, and the language of a per-language field, in each usage entry', async () => {
    const background = await image(1)
    await payload.update({ collection: 'books', id: main.id, data: { home: { background: background.id } } })
    expect(await findMediaUsage(payload, background.id)).toEqual(['สมุดเมนู main : รูปพื้นหลัง (th)'])
    const card = await image(2)
    await payload.create({ collection: 'reviews', data: { book: main.id, cardImage: card.id, alt: 'ฟิลเลอร์ปาก' } })
    expect(await findMediaUsage(payload, card.id)).toEqual(['รีวิว ฟิลเลอร์ปาก : รูปการ์ด'])
  })

  it('leaves the locale of the calling request alone', async () => {
    const used = await image(1)
    const req = await createLocalReq({ locale: 'en' }, payload)
    const fallbackLocale = req.fallbackLocale
    await findMediaUsage(payload, used.id, req)
    await findLinkUsage(payload, { collection: 'books', id: main.id }, req)
    expect(req.locale).toBe('en')
    expect(req.fallbackLocale).toEqual(fallbackLocale)
  })

  describe('links', () => {
    it('refuses to delete a position page that a hotspot links to, names the slide page, and allows it once the link is gone', async () => {
      const target = await payload.create({ collection: 'position-pages', data: { book: main.id, slug: 'armpits', locales: ALL } })
      const slides = await payload.create({
        collection: 'slide-pages',
        data: { book: main.id, slug: 'knowledge', locales: ALL, slides: [{ hotspots: [hotspotTo('position-pages', target.id)] }] },
      })
      const error = await expectApiError(payload.delete({ collection: 'position-pages', id: target.id }), 400, 'หน้าสไลด์ knowledge : ลิงก์บนรูป (th)')
      expect(error.message).toMatch(THAI)
      await payload.update({ collection: 'slide-pages', id: slides.id, data: { slides: [{ hotspots: [] }] } })
      await payload.delete({ collection: 'position-pages', id: target.id })
    })

    it('refuses to delete a page linked only from the English navigation', async () => {
      const target = await payload.create({ collection: 'review-pages', data: { book: main.id, slug: 'reviews', locales: ALL } })
      await payload.update({
        collection: 'books',
        id: main.id,
        locale: 'en',
        data: { nav: [{ label: 'Reviews', link: { type: 'internal', page: { relationTo: 'review-pages', value: target.id } } }] },
      })
      await expectApiError(payload.delete({ collection: 'review-pages', id: target.id }), 400, 'สมุดเมนู main : เมนูนำทาง (en)')
      expect(await findLinkUsage(payload, { collection: 'review-pages', id: target.id })).toEqual(['สมุดเมนู main : เมนูนำทาง (en)'])
    })

    it('refuses to delete a page linked from a home menu button', async () => {
      const target = await payload.create({ collection: 'slide-pages', data: { book: main.id, slug: 'promotion', locales: ALL } })
      const cool = await createBook(payload, 'coolyag')
      await payload.update({
        collection: 'books',
        id: cool.id,
        data: { home: { menuButtons: [{ link: { type: 'internal', page: { relationTo: 'slide-pages', value: target.id } } }] } },
      })
      await expectApiError(payload.delete({ collection: 'slide-pages', id: target.id }), 400, 'สมุดเมนู coolyag : ปุ่มเมนู (th)')
    })

    it('refuses to delete a book that another book navigation links to, and allows it once the link is gone', async () => {
      const cool = await createBook(payload, 'coolyag')
      await payload.update({
        collection: 'books',
        id: main.id,
        data: { nav: [{ label: 'Cool YAG', link: { type: 'internal', page: { relationTo: 'books', value: cool.id } } }] },
      })
      const error = await expectApiError(payload.delete({ collection: 'books', id: cool.id }), 400, 'สมุดเมนู main : เมนูนำทาง (th)')
      expect(error.message).toMatch(THAI)
      await payload.update({ collection: 'books', id: main.id, data: { nav: [] } })
      await payload.delete({ collection: 'books', id: cool.id })
    })

    it('lets a book whose own navigation links to its home be deleted', async () => {
      const cool = await createBook(payload, 'coolyag')
      await payload.update({
        collection: 'books',
        id: cool.id,
        data: { nav: [{ label: 'หน้าแรก', link: { type: 'internal', page: { relationTo: 'books', value: cool.id } } }] },
      })
      await payload.delete({ collection: 'books', id: cool.id })
    })

    it('lets a bulk wipe skip the link guards', async () => {
      const cool = await createBook(payload, 'coolyag')
      const target = await payload.create({ collection: 'position-pages', data: { book: cool.id, slug: 'armpits', locales: ALL } })
      await payload.create({ collection: 'slide-pages', data: { book: cool.id, slug: 'knowledge', locales: ALL, slides: [{ hotspots: [hotspotTo('position-pages', target.id)] }] } })
      await payload.update({ collection: 'books', id: main.id, data: { nav: [{ label: 'Cool YAG', link: { type: 'internal', page: { relationTo: 'books', value: cool.id } } }] } })
      await resetDb(payload)
      for (const collection of ['books', 'slide-pages', 'position-pages'] as const) {
        expect((await payload.count({ collection })).totalDocs).toBe(0)
      }
    })
  })

  describe('every place in the guard lists', () => {
    // A new document that holds only the place under test (plus its required fields).
    const baseFor = async (collection: CollectionSlug): Promise<Record<string, unknown>> => {
      if (collection === 'books') return { name: 'อื่น', slug: 'other', isRoot: false, homeLayout: 'main' }
      if (collection === 'reviews') return { book: main.id, cardImage: (await image(99)).id }
      return { book: main.id, slug: 'other', locales: ALL }
    }
    const ROW_EXTRAS = {
      hotspots: { x: 0, y: 0, width: 10, height: 10 },
      menuButtons: { link: { type: 'external', url: 'https://example.com/' } },
    }

    it.each(MEDIA_USES.map((use) => [nameOf(use), use] as const))('refuses to delete an image used in %s', async (_name, use) => {
      const used = await image(1)
      const place = dataAt(fieldsOf(use), use.path, used.id, ROW_EXTRAS)
      if ('global' in use) await payload.updateGlobal({ slug: use.global, data: { siteUrl: 'https://x.test', ...place } })
      else await createIn(use.collection, { ...(await baseFor(use.collection)), ...place })
      expect(await findMediaUsage(payload, used.id)).toHaveLength(1)
      await expectApiError(payload.delete({ collection: 'media', id: used.id }), 400, 'ยังถูกใช้')
    })

    it.each(LINK_USES.map((use) => [nameOf(use), use] as const))('refuses to delete a page linked from %s', async (_name, use) => {
      const target = await payload.create({ collection: 'position-pages', data: { book: main.id, slug: 'armpits', locales: ALL } })
      const place = dataAt(fieldsOf(use), use.path, { relationTo: 'position-pages', value: target.id }, ROW_EXTRAS)
      await createIn(use.collection, { ...(await baseFor(use.collection)), ...place })
      expect(await findLinkUsage(payload, { collection: 'position-pages', id: target.id })).toHaveLength(1)
      await expectApiError(payload.delete({ collection: 'position-pages', id: target.id }), 400, 'ยังมีลิงก์')
    })

    const inBook: Partial<Record<CollectionSlug, (book: number) => Promise<unknown>>> = {
      'slide-pages': (book) => payload.create({ collection: 'slide-pages', data: { book, slug: 'promotion', locales: ALL } }),
      'review-pages': (book) => payload.create({ collection: 'review-pages', data: { book, slug: 'reviews', locales: ALL } }),
      'form-pages': (book) => payload.create({ collection: 'form-pages', data: { book, slug: 'form', locales: ALL, formActionUrl: 'https://example.com/form' } }),
      'position-pages': (book) => payload.create({ collection: 'position-pages', data: { book, slug: 'armpits', locales: ALL } }),
      reviews: async (book) => payload.create({ collection: 'reviews', data: { book, cardImage: (await image(1)).id } }),
      'review-categories': (book) => payload.create({ collection: 'review-categories', data: { book, code: 'filler', label: 'ฟิลเลอร์' } }),
    }
    it.each(BOOK_REFERRERS)('refuses to delete a book that still holds a document of %s', async (collection) => {
      const book = await createBook(payload, 'coolyag')
      const create = inBook[collection]
      expect(create, `no test data for ${collection}`).toBeDefined()
      await create!(book.id)
      const label = payload.collections[collection].config.labels.plural
      await expectApiError(payload.delete({ collection: 'books', id: book.id }), 400, typeof label === 'string' ? label : collection)
    })

    it('covers every image field, every book field and every link field in the config', () => {
      const found = { media: [] as string[], books: [] as string[], links: [] as string[] }
      const owners = [
        ...payload.config.collections.filter((c) => !c.slug.startsWith('payload-')).map((c) => ({ owner: c.slug, fields: c.flattenedFields })),
        ...payload.config.globals.map((g) => ({ owner: g.slug, fields: g.flattenedFields })),
      ]
      for (const { owner, fields } of owners) {
        walkFields(fields, ({ field, path, localized }) => {
          const key = `${owner} ${path.join('.')} ${localized ?? '-'}`
          if (field.type === 'upload' && [field.relationTo].flat().includes('media')) found.media.push(key)
          if (field.type !== 'relationship') return
          const targets = [field.relationTo].flat()
          if (field.name === 'book' && targets.length === 1 && targets[0] === 'books') found.books.push(`${owner} ${path.join('.')}`)
          else if (targets.some((target) => PAGE_COLLECTIONS.includes(target))) found.links.push(key)
        })
      }
      const keyOf = (use: Use) => `${nameOf(use)} ${use.localized ?? '-'}`
      expect(found.media.sort()).toEqual(MEDIA_USES.map(keyOf).sort())
      expect(found.books.sort()).toEqual(BOOK_REFERRERS.map((slug) => `${slug} book`).sort())
      expect(found.links.sort()).toEqual(LINK_USES.map(keyOf).sort())
    })
  })
})
