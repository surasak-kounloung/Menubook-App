import type { Payload } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'

import config from '@payload-config'
import { revalidatePublicAfterChange, revalidatePublicAfterDelete, revalidatePublicAfterGlobalChange, revalidatePublicPages } from '@/hooks/revalidatePublic'
import { revalidateReviewAfterChange } from '@/hooks/reviewOrder'
import { previewPath } from '@/lib/previewPath'

import { seedPublicSite, type SeededSite } from '../helpers/publicSite'
import { getTestPayload, resetDb } from '../helpers/testPayload'

let payload: Payload
let site: SeededSite
beforeAll(async () => {
  payload = await getTestPayload()
  await resetDb(payload)
  site = await seedPublicSite(payload)
}, 180_000)

describe('cache revalidation hooks', () => {
  it('do nothing outside a Next.js request, so the CLI import and tests keep working', async () => {
    expect(() => revalidatePublicPages()).not.toThrow()
    const updated = await payload.update({ collection: 'slide-pages', id: site.pages.coolPromotion, data: { meta: { title: 'x' } }, locale: 'th', overrideAccess: true })
    expect(updated.meta?.title).toBe('x')
  })

  it('are attached to every collection the public pages read, and to the site settings', async () => {
    const resolved = await config
    for (const slug of ['books', 'slide-pages', 'review-pages', 'reviews', 'review-categories', 'position-pages', 'form-pages', 'media']) {
      const collection = resolved.collections.find((c) => c.slug === slug)
      // reviews use their own hook, which honours SKIP_REVALIDATE
      expect(collection?.hooks?.afterChange, slug).toContain(slug === 'reviews' ? revalidateReviewAfterChange : revalidatePublicAfterChange)
      expect(collection?.hooks?.afterDelete, slug).toContain(revalidatePublicAfterDelete)
    }
    expect(resolved.globals.find((g) => g.slug === 'site-settings')?.hooks?.afterChange).toContain(revalidatePublicAfterGlobalChange)
  })
})

describe('preview links', () => {
  it('point at the public page of the document in the admin language', async () => {
    expect(await previewPath(payload, 'books', site.books.main, 'en')).toBe('/en/')
    expect(await previewPath(payload, 'books', site.books.coolyag, 'th')).toBe('/coolyag/')
    const knowledge = await payload.findByID({ collection: 'slide-pages', id: site.pages.knowledge, depth: 0, overrideAccess: true })
    expect(await previewPath(payload, 'slide-pages', knowledge, 'cn')).toBe('/coolyag/cn/knowledge/')
    const back = await payload.findByID({ collection: 'position-pages', id: site.pages.back, depth: 0, overrideAccess: true })
    expect(await previewPath(payload, 'position-pages', back, 'th')).toBe('/coolyag/position/back/')
  })

  it('fall back to an enabled language, and send a review to the review page of its book', async () => {
    const form = await payload.findByID({ collection: 'form-pages', id: site.pages.form, depth: 0, overrideAccess: true })
    expect(await previewPath(payload, 'form-pages', form, 'en')).toBe('/coolyag/evaluation-form/')
    const review = await payload.findByID({ collection: 'reviews', id: site.reviews[0], depth: 0, overrideAccess: true })
    expect(await previewPath(payload, 'reviews', review, 'en')).toBe('/en/reviews/')
    expect(await previewPath(payload, 'site-settings', {}, 'cn')).toBe('/cn/')
  })

  it('send a review category to the review page of its book, and nowhere when the book has none', async () => {
    const category = await payload.find({ collection: 'review-categories', where: { code: { equals: 'filler-undereye' } }, limit: 1, depth: 0, overrideAccess: true })
    expect(await previewPath(payload, 'review-categories', category.docs[0], 'en')).toBe('/en/reviews/')
    expect(await previewPath(payload, 'review-categories', category.docs[0], 'th')).toBe('/reviews/')
    const bare = await payload.create({ collection: 'books', data: { name: 'bare', slug: 'bare', homeLayout: 'coolyag' }, overrideAccess: true })
    expect(await previewPath(payload, 'review-categories', { book: bare.id }, 'th')).toBeNull()
  })

  it('are offered on the page, book and review collections and the site settings, labelled ดูหน้าเว็บ', async () => {
    const resolved = await config
    for (const slug of ['books', 'slide-pages', 'review-pages', 'reviews', 'review-categories', 'position-pages', 'form-pages']) {
      expect(typeof resolved.collections.find((c) => c.slug === slug)?.admin?.preview, slug).toBe('function')
    }
    expect(typeof resolved.globals.find((g) => g.slug === 'site-settings')?.admin?.preview).toBe('function')
    expect(resolved.i18n?.translations?.th).toMatchObject({ version: { preview: 'ดูหน้าเว็บ' } })
  })
})
