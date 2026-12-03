import { createLocalReq, type CollectionBeforeValidateHook, type Payload } from 'payload'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { uniquePageSlug } from '@/hooks/uniquePageSlug'
import type { Book, SlidePage } from '@/payload-types'

import { makeImage, uploadImage } from '../helpers/images'
import { omitsDefaults } from '../helpers/createData'
import { expectFieldError, expectSlugError } from '../helpers/expectSlugError'
import { createBook, getTestPayload, resetDb } from '../helpers/testPayload'

let payload: Payload
let main: Book
let cool: Book

const ALL: ('th' | 'en' | 'cn')[] = ['th', 'en', 'cn']
let n = 0
const img = async () => uploadImage(payload, 'slide.webp', await makeImage({ width: 1200, height: 1920, format: 'webp', seed: ++n }), 'image/webp')

describe('slide, position and form pages', () => {
  beforeAll(async () => {
    payload = await getTestPayload()
  })

  beforeEach(async () => {
    await resetDb(payload)
    main = await createBook(payload, 'main', { isRoot: true })
    cool = await createBook(payload, 'coolyag')
  })

  it('keeps slides separate per language and shows new slides by default', async () => {
    const a = await img(); const b = await img(); const c = await img()
    const page = await payload.create({ collection: 'slide-pages', locale: 'th', data: omitsDefaults<SlidePage>({ book: main.id, slug: 'promotion', slides: [{ image: a.id }, { image: b.id }, { image: c.id }] }) })  // locales default is what this test asserts
    await payload.update({ collection: 'slide-pages', id: page.id, locale: 'en', data: { slides: [{ image: a.id, visible: false }] } })
    const th = await payload.findByID({ collection: 'slide-pages', id: page.id, locale: 'th' })
    const en = await payload.findByID({ collection: 'slide-pages', id: page.id, locale: 'en' })
    expect(th.slides).toHaveLength(3)
    expect(th.slides![0].visible).toBe(true)
    expect(en.slides).toHaveLength(1)
    expect(en.slides![0].visible).toBe(false)
    expect(th.locales).toEqual(['th', 'en', 'cn'])
  })
  it('links a hotspot to a position page', async () => {
    const pos = await payload.create({ collection: 'position-pages', data: { locales: ALL, book: cool.id, slug: 'armpits' } })
    const a = await img()
    const page = await payload.create({ collection: 'slide-pages', data: { locales: ALL, book: cool.id, slug: 'knowledge', slides: [{ image: a.id, hotspots: [{ link: { type: 'internal', page: { relationTo: 'position-pages', value: pos.id } }, x: 102, y: 180, width: 282, height: 282 }] }] } })
    const read = await payload.findByID({ collection: 'slide-pages', id: page.id, depth: 1 })
    const spot = read.slides![0].hotspots![0]
    expect((spot.link!.page as { value: { slug: string } }).value.slug).toBe('armpits')
    expect([spot.x, spot.y, spot.width, spot.height]).toEqual([102, 180, 282, 282])
  })
  it('rejects a duplicate top-level slug in the same book across collections', async () => {
    await payload.create({ collection: 'slide-pages', data: { locales: ALL, book: cool.id, slug: 'promotion' } })
    await expect(payload.create({ collection: 'slide-pages', data: { locales: ALL, book: cool.id, slug: 'promotion' } })).rejects.toThrow()
    await expect(payload.create({ collection: 'form-pages', data: { locales: ALL, book: cool.id, slug: 'promotion', formActionUrl: 'https://docs.google.com/forms/x' } })).rejects.toThrow()
  })
  it('allows the same slug in another book and in the position space', async () => {
    await payload.create({ collection: 'slide-pages', data: { locales: ALL, book: cool.id, slug: 'promotion' } })
    await payload.create({ collection: 'slide-pages', data: { locales: ALL, book: main.id, slug: 'promotion' } })
    await payload.create({ collection: 'position-pages', data: { locales: ALL, book: cool.id, slug: 'promotion' } })
    await expect(payload.create({ collection: 'position-pages', data: { locales: ALL, book: cool.id, slug: 'promotion' } })).rejects.toThrow()
  })
  it.each(['en', 'cn', 'position', 'Promo', 'a b'])('rejects the page slug %s', async (slug) => {
    await expect(payload.create({ collection: 'slide-pages', data: { locales: ALL, book: cool.id, slug } })).rejects.toThrow()
  })
  it('rejects a root page slug that equals a book slug, and a book slug that equals a root page slug', async () => {
    await expect(payload.create({ collection: 'slide-pages', data: { locales: ALL, book: main.id, slug: 'coolyag' } })).rejects.toThrow()
    await payload.create({ collection: 'slide-pages', data: { locales: ALL, book: main.id, slug: 'picolaser' } })
    await expect(createBook(payload, 'picolaser')).rejects.toThrow()
  })
  it('stores a form page with text and select fields', async () => {
    const form = await payload.create({ collection: 'form-pages', locale: 'th', data: { book: cool.id, slug: 'evaluation-form', locales: ['th'], heading: 'แบบประเมิน', formActionUrl: 'https://docs.google.com/forms/u/0/d/e/x/formResponse', fields: [{ label: 'HN:', entryName: 'entry.657383325', type: 'text' }, { label: 'พนักงานด้านหน้า', entryName: 'entry.1891674279', type: 'select', options: [{ value: '1' }, { value: '2' }] }] } })
    expect(form.locales).toEqual(['th'])
    expect(form.fields![1].options).toHaveLength(2)
  })
  it('accepts only an http or https form target', async () => {
    await expectFieldError(
      payload.create({ collection: 'form-pages', data: { book: cool.id, slug: 'evaluation-form', locales: ['th'], formActionUrl: 'javascript:alert(1)' } }),
      'formActionUrl',
      'URL ต้องขึ้นต้นด้วย http:// หรือ https://',
    )
    const form = await payload.create({ collection: 'form-pages', data: { book: cool.id, slug: 'evaluation-form', locales: ['th'], formActionUrl: 'http://example.com/form' } })
    expect(form.formActionUrl).toBe('http://example.com/form')
  })
  it('rejects a hotspot without a page and accepts one with a page', async () => {
    const pos = await payload.create({ collection: 'position-pages', data: { locales: ALL, book: cool.id, slug: 'armpits' } })
    const box = { x: 0, y: 0, width: 10, height: 10 }
    await expectFieldError(
      payload.create({ collection: 'slide-pages', data: { locales: ALL, book: cool.id, slug: 'knowledge', slides: [{ hotspots: [{ link: { type: 'internal' }, ...box }] }] } }),
      'slides.0.hotspots.0.link.page',
      'ลิงก์ภายในต้องเลือกหน้าปลายทาง',
    )
    const page = await payload.create({
      collection: 'slide-pages',
      data: { locales: ALL, book: cool.id, slug: 'knowledge', slides: [{ hotspots: [{ link: { type: 'internal', page: { relationTo: 'position-pages', value: pos.id } }, ...box }] }] },
    })
    expect(page.slides![0].hotspots).toHaveLength(1)
  })
  it('titles pages in the back office with their slug and book name, so pages of two books differ', async () => {
    const inMain = await payload.create({ collection: 'slide-pages', data: { locales: ALL, book: main.id, slug: 'promotion' } })
    const inCool = await payload.create({ collection: 'slide-pages', data: { locales: ALL, book: cool.id, slug: 'promotion' } })
    expect(inMain.title).toBe('promotion (main)')
    expect(inCool.title).toBe('promotion (coolyag)')
    const renamed = await payload.update({ collection: 'slide-pages', id: inCool.id, data: { slug: 'promo' } })
    expect(renamed.title).toBe('promo (coolyag)')
  })
  it('titles every page collection and uses the title in pickers', async () => {
    const position = await payload.create({ collection: 'position-pages', data: { locales: ALL, book: cool.id, slug: 'armpits' } })
    const form = await payload.create({ collection: 'form-pages', data: { locales: ALL, book: cool.id, slug: 'evaluation-form', formActionUrl: 'https://example.com/form' } })
    const review = await payload.create({ collection: 'review-pages', data: { locales: ALL, book: main.id, slug: 'reviews' } })
    expect([position.title, form.title, review.title]).toEqual(['armpits (coolyag)', 'evaluation-form (coolyag)', 'reviews (main)'])
    for (const slug of ['slide-pages', 'review-pages', 'position-pages', 'form-pages'] as const) {
      expect(payload.collections[slug].config.admin.useAsTitle, slug).toBe('title')
    }
  })
  it('keeps a version history for slide pages', async () => {
    const page = await payload.create({ collection: 'slide-pages', data: { locales: ALL, book: cool.id, slug: 'promotion' } })
    await payload.update({ collection: 'slide-pages', id: page.id, data: { slug: 'promo' } })
    expect((await payload.findVersions({ collection: 'slide-pages', where: { parent: { equals: page.id } } })).totalDocs).toBeGreaterThanOrEqual(2)
  })

  describe('slug rule messages', () => {
    it('names the page type that a top-level slug clashes with', async () => {
      await payload.create({ collection: 'slide-pages', data: { locales: ALL, book: cool.id, slug: 'promotion' } })
      await expectSlugError(
        payload.create({ collection: 'form-pages', data: { locales: ALL, book: cool.id, slug: 'promotion', formActionUrl: 'https://docs.google.com/forms/x' } }),
        'ซ้ำกับหน้าสไลด์ที่มีอยู่แล้วในสมุดนี้ (พื้นที่ระดับบน)',
      )
    })
    it('reports a slug clash with a Thai message from the first line on', async () => {
      await payload.create({ collection: 'slide-pages', data: { locales: ALL, book: cool.id, slug: 'promotion' } })
      const error = await expectSlugError(payload.create({ collection: 'slide-pages', data: { locales: ALL, book: cool.id, slug: 'promotion' } }), 'ซ้ำกับหน้าสไลด์')
      expect(error.message).toMatch(/^[฀-๿]/)
    })
    it('names the position space when a position slug is duplicated', async () => {
      await payload.create({ collection: 'position-pages', data: { locales: ALL, book: cool.id, slug: 'armpits' } })
      await expectSlugError(
        payload.create({ collection: 'position-pages', data: { locales: ALL, book: cool.id, slug: 'armpits' } }),
        'ซ้ำกับหน้าตำแหน่งที่มีอยู่แล้วในสมุดนี้ (พื้นที่ตำแหน่ง)',
      )
    })
    it('rejects a root page that takes another book slug', async () => {
      await expectSlugError(
        payload.create({ collection: 'slide-pages', data: { locales: ALL, book: main.id, slug: 'coolyag' } }),
        'ซ้ำกับ slug ของสมุดเมนูอื่น',
      )
    })
    it('rejects a book that takes a root page slug', async () => {
      await payload.create({ collection: 'slide-pages', data: { locales: ALL, book: main.id, slug: 'picolaser' } })
      await expectSlugError(createBook(payload, 'picolaser'), 'ซ้ำกับหน้าสไลด์ของสมุดหลัก')
    })
    it('rejects a reserved route slug on a root page but allows it in another book', async () => {
      await expectSlugError(
        payload.create({ collection: 'slide-pages', data: { locales: ALL, book: main.id, slug: 'admin' } }),
        'ถูกระบบสงวนไว้',
      )
      await payload.create({ collection: 'form-pages', data: { locales: ALL, book: cool.id, slug: 'admin', formActionUrl: 'https://docs.google.com/forms/x' } })
    })
    it('lets a root page share the root book slug and keeps the root book editable', async () => {
      await payload.create({ collection: 'slide-pages', data: { locales: ALL, book: main.id, slug: 'main' } })
      const updated = await payload.update({ collection: 'books', id: main.id, data: { name: 'หลัก 2' } })
      expect(updated.name).toBe('หลัก 2')
    })
    it('rejects renaming a book to the slug of a top-level page of the root book', async () => {
      await payload.create({ collection: 'review-pages', data: { locales: ALL, book: main.id, slug: 'reviews' } })
      await expectSlugError(payload.update({ collection: 'books', id: cool.id, data: { slug: 'reviews' } }), 'ซ้ำกับหน้ารีวิวของสมุดหลัก')
    })
    it('lets a page in a non-root book use the slug of another book', async () => {
      await createBook(payload, 'picolaser')
      const page = await payload.create({ collection: 'slide-pages', data: { locales: ALL, book: cool.id, slug: 'picolaser' } })
      expect(page.slug).toBe('picolaser')
    })
    it('saves position, form and review pages again without clashing with themselves', async () => {
      const position = await payload.create({ collection: 'position-pages', data: { locales: ALL, book: cool.id, slug: 'armpits' } })
      const form = await payload.create({ collection: 'form-pages', data: { locales: ALL, book: cool.id, slug: 'evaluation-form', formActionUrl: 'https://docs.google.com/forms/x' } })
      const review = await payload.create({ collection: 'review-pages', data: { locales: ALL, book: cool.id, slug: 'reviews' } })
      expect((await payload.update({ collection: 'position-pages', id: position.id, data: { locales: ['th'] } })).slug).toBe('armpits')
      expect((await payload.update({ collection: 'form-pages', id: form.id, data: { heading: 'แบบประเมิน' } })).slug).toBe('evaluation-form')
      expect((await payload.update({ collection: 'review-pages', id: review.id, data: { heading: 'รีวิว' } })).slug).toBe('reviews')
    })
    it('recognises the root book when the page names it by a string id', async () => {
      const hook = uniquePageSlug('top-level')
      const req = await createLocalReq({}, payload)
      const args: Parameters<CollectionBeforeValidateHook>[0] = {
        collection: payload.collections['slide-pages'].config,
        context: {},
        data: { slug: 'admin', book: String(main.id), locales: ALL },
        operation: 'create',
        req,
      }
      await expectSlugError(Promise.resolve(hook(args)), 'ถูกระบบสงวนไว้')
    })
  })
})
