import type { Payload } from 'payload'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { loadSlidePagesOverview } from '@/lib/admin/slidePagesOverview'
import type { Media, User } from '@/payload-types'

import { makeImage, uploadImage } from '../helpers/images'
import { createBook, createUser, getTestPayload, resetDb } from '../helpers/testPayload'

let payload: Payload
let editor: User
let imageA: Media
let imageB: Media
let imageC: Media

const ALL = ['th', 'en', 'cn'] as ('th' | 'en' | 'cn')[]

describe('slide pages overview loader', () => {
  beforeAll(async () => {
    payload = await getTestPayload()
  })

  beforeEach(async () => {
    await resetDb(payload)
    editor = await createUser(payload, 'editor')
    imageA = await uploadImage(payload, 'a.jpg', await makeImage({ width: 1200, height: 800, format: 'jpeg', seed: 1 }), 'image/jpeg')
    imageB = await uploadImage(payload, 'b.jpg', await makeImage({ width: 1200, height: 800, format: 'jpeg', seed: 2 }), 'image/jpeg')
    imageC = await uploadImage(payload, 'c.jpg', await makeImage({ width: 1200, height: 800, format: 'jpeg', seed: 3 }), 'image/jpeg')
  })

  it('counts slides per language and uses the first shown Thai slide as the cover', async () => {
    const book = await createBook(payload, 'main', { isRoot: true })
    const created = await payload.create({ collection: 'slide-pages', data: { book: book.id, slug: 'promotion', locales: ALL } })
    await payload.update({
      collection: 'slide-pages',
      id: created.id,
      locale: 'th',
      data: { slides: [{ image: imageA.id, visible: false }, { image: imageB.id, visible: true }, { image: imageC.id, visible: true }] },
    })
    await payload.update({ collection: 'slide-pages', id: created.id, locale: 'en', data: { slides: [{ image: imageA.id, visible: true }] } })

    const [page] = await loadSlidePagesOverview(payload, editor)
    expect(page.counts).toEqual([
      { code: 'th', label: 'ไทย', count: 3 },
      { code: 'en', label: 'English', count: 1 },
      { code: 'cn', label: '中文', count: 0 },
    ])
    expect(page.coverUrl).toBe(`/media/${imageB.prefix}/${encodeURIComponent(imageB.sizes!.thumb!.filename!)}`)
    expect(page.href).toBe(`/vsq-backoffice/collections/slide-pages/${page.id}`)
    expect(page.title).toBe('promotion (main)')
  })

  it('gives no cover when no Thai slide is shown', async () => {
    const book = await createBook(payload, 'main', { isRoot: true })
    const created = await payload.create({ collection: 'slide-pages', data: { book: book.id, slug: 'promotion', locales: ALL } })
    await payload.update({ collection: 'slide-pages', id: created.id, locale: 'th', data: { slides: [{ image: imageA.id, visible: false }] } })
    const [page] = await loadSlidePagesOverview(payload, editor)
    expect(page.coverUrl).toBeNull()
  })

  it('lists pages in creation order', async () => {
    const book = await createBook(payload, 'main', { isRoot: true })
    const first = await payload.create({ collection: 'slide-pages', data: { book: book.id, slug: 'zeta', locales: ALL } })
    const second = await payload.create({ collection: 'slide-pages', data: { book: book.id, slug: 'alpha', locales: ALL } })
    const pages = await loadSlidePagesOverview(payload, editor)
    expect(pages.map((p) => p.id)).toEqual([first.id, second.id])
  })
})
