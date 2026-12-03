import type { Payload } from 'payload'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { resolvePage } from '@/lib/resolvePage'

import { makeImage, uploadImage } from '../helpers/images'
import { createBook, getTestPayload, resetDb } from '../helpers/testPayload'

let payload: Payload

const ALL: ('th' | 'en' | 'cn')[] = ['th', 'en', 'cn']
const type = async (...segments: string[]) => (await resolvePage(payload, segments))?.type ?? null

describe('resolvePage', () => {
  beforeAll(async () => {
    payload = await getTestPayload()
  })

  beforeEach(async () => {
    await resetDb(payload)
    const main = await createBook(payload, 'main', { isRoot: true })
    const cool = await createBook(payload, 'coolyag')
    await payload.create({ collection: 'slide-pages', data: { book: main.id, slug: 'promotion', locales: ALL } })
    await payload.create({ collection: 'review-pages', data: { book: main.id, slug: 'reviews', locales: ALL } })
    await payload.create({ collection: 'position-pages', data: { book: cool.id, slug: 'armpits', locales: ALL } })
    await payload.create({
      collection: 'form-pages',
      data: { book: cool.id, slug: 'evaluation-form', locales: ['th'], formActionUrl: 'https://example.com/form' },
    })
  })

  it('resolves every page type', async () => {
    expect(await type()).toBe('home')
    expect(await type('cn')).toBe('home')
    expect(await type('promotion')).toBe('slides')
    expect(await type('en', 'reviews')).toBe('reviews')
    expect(await type('coolyag')).toBe('home')
    expect(await type('coolyag', 'cn', 'position', 'armpits')).toBe('position')
    expect(await type('coolyag', 'evaluation-form')).toBe('form')
  })

  it('returns the book and locale', async () => {
    const page = await resolvePage(payload, ['coolyag', 'en', 'position', 'armpits'])
    expect(page && page.book.slug).toBe('coolyag')
    expect(page && page.locale).toBe('en')
  })

  it('returns null for pages that do not exist', async () => {
    expect(await type('nope')).toBeNull()
    expect(await type('coolyag', 'en', 'evaluation-form')).toBeNull()
    expect(await type('promotion', 'extra')).toBeNull()
    expect(await type('coolyag', 'position')).toBeNull()
    expect(await type('coolyag', 'position', 'armpits', 'extra')).toBeNull()
    expect(await type('EN')).toBeNull()
    expect(await type('coolyag', 'promotion')).toBeNull()
  })

  it('returns the book read in the path language with relations populated', async () => {
    const { docs } = await payload.find({ collection: 'books', where: { isRoot: { equals: true } }, limit: 1, depth: 0 })
    const mainId = docs[0].id
    const image = await uploadImage(payload, 'bg.webp', await makeImage({ width: 600, height: 800, format: 'webp' }), 'image/webp')
    await payload.update({
      collection: 'books',
      id: mainId,
      locale: 'th',
      data: { nav: [{ label: 'โปรโมชัน', link: { type: 'external', url: 'https://example.com/' } }], home: { background: image.id } },
    })
    await payload.update({ collection: 'books', id: mainId, locale: 'en', data: { nav: [{ label: 'Promotion', link: { type: 'external', url: 'https://example.com/' } }] } })

    const labels = async (...segments: string[]) => {
      const page = await resolvePage(payload, segments)
      return page?.book.nav?.map((item) => item.label)
    }
    expect(await labels('en')).toEqual(['Promotion'])
    expect(await labels()).toEqual(['โปรโมชัน'])
    expect(await labels('cn')).toEqual(['โปรโมชัน'])
    expect(await labels('en', 'reviews')).toEqual(['Promotion'])

    const home = await resolvePage(payload, ['en'])
    const background = home?.book.home?.background
    expect(typeof background === 'object' && background !== null && background.filename).toMatch(/^bg-[0-9a-f]{8}\.webp$/)
  })

  it('returns null for segments that cannot be slugs, before reading any page', async () => {
    expect(await type('\0')).toBeNull()
    expect(await type('coolyag', 'position', '\0')).toBeNull()
    expect(await type('favicon.ico')).toBeNull()

    const find = vi.spyOn(payload, 'find')
    const findByID = vi.spyOn(payload, 'findByID')
    try {
      expect(await type('favicon.ico')).toBeNull()
      expect(find).toHaveBeenCalledTimes(1) // the list of books, needed to parse the path
      expect(findByID).not.toHaveBeenCalled()
    } finally {
      find.mockRestore()
      findByID.mockRestore()
    }
  })

  it('returns null when there is no root book', async () => {
    await resetDb(payload)
    expect(await type()).toBeNull()
  })
})
