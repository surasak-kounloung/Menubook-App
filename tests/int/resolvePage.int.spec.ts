import type { Payload } from 'payload'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { resolvePage } from '@/lib/resolvePage'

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

  it('returns null when there is no root book', async () => {
    await resetDb(payload)
    expect(await type()).toBeNull()
  })
})
