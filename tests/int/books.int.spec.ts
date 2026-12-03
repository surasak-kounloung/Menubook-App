import type { Payload } from 'payload'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { expectApiError } from '../helpers/expectApiError'
import { expectFieldError, expectSlugError } from '../helpers/expectSlugError'
import { makeImage, uploadImage } from '../helpers/images'
import { createUser, getTestPayload, resetDb } from '../helpers/testPayload'

let payload: Payload

const THAI_START = /^[฀-๿]/

const base = { name: 'Cool YAG', slug: 'coolyag', isRoot: false, homeLayout: 'coolyag' as const }

describe('books and site settings', () => {
  beforeAll(async () => {
    payload = await getTestPayload()
  })

  beforeEach(async () => {
    await resetDb(payload)
  })

  it.each(['admin', 'api', 'media', 'assets', 'en', 'cn', '_next', 'position', 'CoolYag', 'cool yag'])('rejects the slug %s', async (slug) => {
    await expect(payload.create({ collection: 'books', data: { ...base, slug } })).rejects.toThrow()
  })
  it('rejects the book slug position with the Thai reserved-slug message', async () => {
    await expectSlugError(payload.create({ collection: 'books', data: { ...base, slug: 'position' } }), 'slug "position" ถูกสงวนไว้ กรุณาใช้ชื่ออื่น')
  })
  it('allows only one root book', async () => {
    await payload.create({ collection: 'books', data: { name: 'หลัก', slug: 'main', isRoot: true, homeLayout: 'main' } })
    await expect(payload.create({ collection: 'books', data: { ...base, isRoot: true } })).rejects.toThrow()
  })
  it('reports a second root book with a Thai message from the first line on', async () => {
    await payload.create({ collection: 'books', data: { name: 'หลัก', slug: 'main', isRoot: true, homeLayout: 'main' } })
    const error = await expectFieldError(payload.create({ collection: 'books', data: { ...base, isRoot: true } }), 'isRoot', 'มีสมุดหลักอยู่แล้ว')
    expect(error.message).toMatch(THAI_START)
  })
  it('lets only admins choose the root book', async () => {
    const editor = await createUser(payload, 'editor')
    const admin = await createUser(payload, 'admin', 'admin-root@test.local')
    const byEditor = await payload.create({ collection: 'books', data: { ...base, isRoot: true }, user: editor, overrideAccess: false })
    expect(byEditor.isRoot).toBe(false)
    const main = await payload.create({ collection: 'books', data: { name: 'หลัก', slug: 'main', isRoot: true, homeLayout: 'main' } })
    expect((await payload.update({ collection: 'books', id: main.id, data: { isRoot: false }, user: editor, overrideAccess: false })).isRoot).toBe(true)
    expect((await payload.update({ collection: 'books', id: main.id, data: { isRoot: false }, user: admin, overrideAccess: false })).isRoot).toBe(false)
  })
  it('turns off Duplicate wherever the copied slug or code would be rejected', async () => {
    for (const slug of ['books', 'slide-pages', 'review-pages', 'position-pages', 'form-pages', 'review-categories'] as const) {
      expect(payload.collections[slug].config.disableDuplicate, slug).toBe(true)
    }
    const book = await payload.create({ collection: 'books', data: base })
    await expectApiError(payload.duplicate({ collection: 'books', id: book.id }), 400, 'cannot be duplicated')
  })
  it('keeps navigation separate per language', async () => {
    const book = await payload.create({ collection: 'books', locale: 'th', data: { ...base, nav: [{ label: 'หน้าแรก', link: { type: 'external', url: 'https://example.com' } }, { label: 'โปรโมชั่น', link: { type: 'external', url: 'https://example.com/p' } }] } })
    await payload.update({ collection: 'books', id: book.id, locale: 'en', data: { nav: [{ label: 'Home', link: { type: 'external', url: 'https://example.com' } }] } })
    expect((await payload.findByID({ collection: 'books', id: book.id, locale: 'th' })).nav).toHaveLength(2)
    expect((await payload.findByID({ collection: 'books', id: book.id, locale: 'en' })).nav).toHaveLength(1)
  })
  it('rejects an external link whose URL is not http or https', async () => {
    await expectFieldError(
      payload.create({ collection: 'books', data: { ...base, nav: [{ label: 'x', link: { type: 'external', url: 'javascript:alert(1)' } }] } }),
      'nav.0.link.url',
      'URL ต้องขึ้นต้นด้วย http:// หรือ https://',
    )
  })
  it('rejects an internal link without a page', async () => {
    await expectFieldError(
      payload.create({ collection: 'books', data: { ...base, nav: [{ label: 'x', link: { type: 'internal' } }] } }),
      'nav.0.link.page',
      'ลิงก์ภายในต้องเลือกหน้าปลายทาง',
    )
  })
  it('accepts an http, an https and an internal link', async () => {
    const main = await payload.create({ collection: 'books', data: { name: 'หลัก', slug: 'main', isRoot: true, homeLayout: 'main' } })
    const nav = [
      { label: 'a', link: { type: 'external' as const, url: 'http://example.com/' } },
      { label: 'b', link: { type: 'external' as const, url: 'https://example.com/p' } },
      { label: 'c', link: { type: 'internal' as const, page: { relationTo: 'books' as const, value: main.id } } },
    ]
    expect((await payload.create({ collection: 'books', data: { ...base, nav } })).nav).toHaveLength(3)
  })
  it('links a menu button to another book home', async () => {
    const main = await payload.create({ collection: 'books', data: { name: 'หลัก', slug: 'main', isRoot: true, homeLayout: 'main' } })
    const img = await uploadImage(payload, 'btn.png', await makeImage({ width: 400, height: 200, format: 'png' }), 'image/png')
    const book = await payload.create({ collection: 'books', data: { ...base, home: { menuButtons: [{ image: img.id, link: { type: 'internal', page: { relationTo: 'books', value: main.id } } }] } } })
    const read = await payload.findByID({ collection: 'books', id: book.id, depth: 1 })
    expect((read.home!.menuButtons![0].link!.page as { value: { slug: string } }).value.slug).toBe('main')
  })
  it('keeps a version history', async () => {
    const book = await payload.create({ collection: 'books', data: base })
    await payload.update({ collection: 'books', id: book.id, data: { name: 'Cool YAG 2' } })
    expect((await payload.findVersions({ collection: 'books', where: { parent: { equals: book.id } } })).totalDocs).toBeGreaterThanOrEqual(2)
  })
  it('hides content from anonymous readers and lets editors edit books', async () => {
    const editor = await createUser(payload, 'editor')
    const book = await payload.create({ collection: 'books', data: base, user: editor, overrideAccess: false })
    expect(book.slug).toBe('coolyag')
    await expect(payload.find({ collection: 'books', overrideAccess: false })).rejects.toThrow()
  })
  it('lets only admins change site settings and stores UI text per language', async () => {
    const editor = await createUser(payload, 'editor')
    const admin = await createUser(payload, 'admin', 'admin2@test.local')
    await expect(payload.updateGlobal({ slug: 'site-settings', data: { siteUrl: 'https://x.test' }, user: editor, overrideAccess: false })).rejects.toThrow()
    await payload.updateGlobal({ slug: 'site-settings', locale: 'th', data: { siteUrl: 'https://menubook.example.com', ui: { backLabel: 'ย้อนกลับ' } }, user: admin, overrideAccess: false })
    await payload.updateGlobal({ slug: 'site-settings', locale: 'en', data: { ui: { backLabel: 'Back' } }, user: admin, overrideAccess: false })
    expect((await payload.findGlobal({ slug: 'site-settings', locale: 'th' })).ui?.backLabel).toBe('ย้อนกลับ')
    expect((await payload.findGlobal({ slug: 'site-settings', locale: 'en' })).ui?.backLabel).toBe('Back')
    expect((await payload.findGlobal({ slug: 'site-settings', locale: 'cn' })).ui?.backLabel).toBe('ย้อนกลับ')
  })
})
