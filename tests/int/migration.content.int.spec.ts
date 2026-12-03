import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { LOCALES, type Locale } from '@/lib/urls'
import { importBookLinks, importBooks } from '@/migration/import/books'
import { toNewLink, type PageIndex } from '@/migration/import/links'
import { MediaImporter } from '@/migration/import/media'
import { importPages } from '@/migration/import/pages'
import { importSettings } from '@/migration/import/settings'
import { readLegacySite } from '@/migration/legacy/site'
import type { LegacySite } from '@/migration/legacy/types'
import { Collector } from '@/migration/report'
import type { Media, PositionPage, SlidePage } from '@/payload-types'
import { buildLegacyFixture } from '../helpers/legacyFixture'
import { getTestPayload, resetDb } from '../helpers/testPayload'

let payload: Payload
let tmp: string
let site: LegacySite
let media: MediaImporter
let out: Collector
let index: PageIndex

const book = async (slug: string, locale: Locale, depth = 2) =>
  (await payload.find({ collection: 'books', where: { slug: { equals: slug } }, locale, depth })).docs[0]

const page = async <C extends 'slide-pages' | 'position-pages' | 'form-pages'>(c: C, bookSlug: string, slug: string, locale: Locale) => {
  const owner = await book(bookSlug, locale, 0)
  return (await payload.find({ collection: c, where: { book: { equals: owner.id }, slug: { equals: slug } }, locale, depth: 1 })).docs[0]
}

/** Site settings survive resetDb: empty what the import wrote (all but the required site URL) for the test files that follow. */
async function clearSettings(): Promise<void> {
  const ui = { backLabel: null, clearLabel: null, submitLabel: null, noResultText: null, searchPrefix: null }
  for (const locale of LOCALES) {
    const images = locale === 'th' ? { logo: null, favicon: null, ogImage: null } : {}
    await payload.updateGlobal({ slug: 'site-settings', locale, fallbackLocale: false, data: { ...images, metaTitle: null, metaDescription: null, ui } })
  }
}

describe('migration: settings, books, pages and links', () => {
  beforeAll(async () => {
    payload = await getTestPayload()
    await resetDb(payload)
    tmp = await mkdtemp(path.join(os.tmpdir(), 'menubook-legacy-'))
    const fx = await buildLegacyFixture(tmp)
    site = readLegacySite(fx.root).site
    media = new MediaImporter(payload, { legacyRoot: fx.root, wpUploadsRoot: fx.wpUploads })
    out = new Collector()
    index = new Map()
    await importSettings(payload, site, media, out)
    await importBooks(payload, site, media, out, index)
    await importPages(payload, site, media, out, index)
    await importBookLinks(payload, site, media, out, index)
  }, 180_000)

  afterAll(async () => {
    await clearSettings()
    await rm(tmp, { recursive: true, force: true })
  })

  it('creates the three books with their layouts and one root', async () => {
    const books = (await payload.find({ collection: 'books', sort: 'createdAt', depth: 0 })).docs
    expect(books.map((b) => [b.slug, b.name, b.isRoot, b.homeLayout])).toEqual([['main', 'สมุดหลัก', true, 'main'], ['coolyag', 'Cool YAG', false, 'coolyag'], ['picolaser', 'Pico Laser', false, 'picolaser']])
  })
  it('imports home banners and background per language', async () => {
    const th = await book('main', 'th'); const en = await book('main', 'en')
    expect(th.home!.banners).toHaveLength(2)
    expect((th.home!.banners![0].image as Media).filename).toMatch(/^banner-1-[0-9a-f]{8}\.jpg$/)
    expect((th.home!.banners![0].image as Media).id).not.toBe((en.home!.banners![0].image as Media).id)
    expect((th.home!.background as Media).filename).toMatch(/^bg-home-/)
    expect((en.home!.background as Media).filename).toMatch(/^bg-home-/)     // ภาษาอื่นได้ของไทยผ่าน fallback
  })
  it('links menu buttons to pages of the same book and to external forms', async () => {
    const cool = await book('coolyag', 'cn', 1)
    const [promo, form, knowledge] = cool.home!.menuButtons!
    expect(promo.link).toMatchObject({ type: 'internal', page: { relationTo: 'slide-pages' } })
    expect(form.link).toMatchObject({ type: 'external', url: 'https://docs.google.com/forms/d/FORM_ID/viewform?edit_requested=true', newTab: true })
    expect((knowledge.link!.page as { value: SlidePage }).value.slug).toBe('knowledge')
    const pico = await book('picolaser', 'en', 0)
    expect(pico.home!.menuButtons!.map((b) => [b.label, b.labelAccent])).toEqual([['Special', 'Promotion!']])     // ปุ่มรีวิวรอหน้ารีวิวใน Task 7
  })
  it('imports navigation per language with the home link pointing at the book', async () => {
    const cool = await book('coolyag', 'th', 1)
    expect(cool.nav!.map((n) => n.label)).toEqual(['หน้าแรก', 'โปรโมชั่น พิเศษ', 'แบบประเมิน', 'ความรู้เรื่องเลเซอร์ขน'])
    expect(cool.nav![0].link).toMatchObject({ type: 'internal', page: { relationTo: 'books' } })
    expect(cool.nav![2].link).toMatchObject({ type: 'external', newTab: true })
    expect((await book('coolyag', 'en', 0)).nav).toHaveLength(4)
  })
  it('skips a navigation item or button whose page is not imported and says which', async () => {
    const main = await book('main', 'cn', 0)       // หน้ารีวิวถูกนำเข้าใน Task 7 ที่นี่จึงยังไม่มี
    expect(main.nav!.map((n) => n.label)).toEqual(['主页', '促销活动'])
    expect(out.skipped).toContainEqual({ what: 'nav-item', where: '/cn/', reason: expect.stringContaining('/cn/reviews/') })
    expect(out.skipped).toContainEqual({ what: 'menu-button', where: '/picolaser/en/', reason: expect.stringContaining('/picolaser/en/reviews/') })
  })
  it('imports slides per language, keeps the hidden one and skips the missing image', async () => {
    const th = await page('slide-pages', 'main', 'promotion', 'th'); const en = await page('slide-pages', 'main', 'promotion', 'en')
    expect(th.slides!.map((s) => [(s.image as Media).filename!.replace(/-[0-9a-f]{8}\./, '.'), s.visible])).toEqual([['01_Cover_TH.webp', true], ['02_ซ่อน_TH.webp', false], ['03_โปร&ฟิลเลอร์_TH.webp', true]])
    expect(en.slides).toHaveLength(2)
    expect(th.locales).toEqual(['th', 'en', 'cn'])
    expect(out.skipped).toContainEqual({ what: 'slide', where: '/promotion/', reason: expect.stringContaining('gone.webp') })
    expect(media.missingLegacyFiles).toEqual(['assets/images/th/promotion/gone.webp'])
  })
  it('imports hotspots with boxes and links to the position pages', async () => {
    const en = await page('slide-pages', 'coolyag', 'knowledge', 'en')
    const spots = en.slides![1].hotspots!
    expect(spots.map((s) => [s.x, s.y, s.width, s.height])).toEqual([[102, 180, 282, 282], [102, 1556, 282, 282]])
    expect(spots.map((s) => (s.link!.page as { relationTo: string; value: PositionPage }).value.slug)).toEqual(['armpits', 'back'])
  })
  it('imports position pages with one image per language', async () => {
    const th = await page('position-pages', 'coolyag', 'armpits', 'th'); const cn = await page('position-pages', 'coolyag', 'armpits', 'cn')
    expect((th.image as Media).filename).toMatch(/^\[Th\]-TB-ตำแหน่ง-รักแร้-[0-9a-f]{8}\.webp$/)
    expect((cn.image as Media).filename).toMatch(/^\[Cn\]-/)
  })
  it('imports the form page for Thai only', async () => {
    const form = await page('form-pages', 'coolyag', 'evaluation-form', 'th')
    expect(form.locales).toEqual(['th'])
    expect(form.formActionUrl).toBe('https://docs.google.com/forms/u/0/d/e/FORM_KEY/formResponse')
    expect(form.fields!.map((f) => [f.label, f.entryName, f.type, (f.options ?? []).map((o) => o.value)])).toEqual([['HN:', 'entry.657383325', 'text', []], ['พนักงานด้านหน้า', 'entry.1891674279', 'select', ['1', '2', '3']]])
    expect([form.submitLabel, form.successMessage]).toEqual(['Submit', 'Your response has been recorded.'])
  })
  it('fills site settings and UI texts per language', async () => {
    const th = await payload.findGlobal({ slug: 'site-settings', locale: 'th', depth: 1 }); const cn = await payload.findGlobal({ slug: 'site-settings', locale: 'cn', depth: 0 })
    expect(th.siteUrl).toBe('https://menubook.example.com')
    expect(th.metaTitle).toBe('V Square Clinic คลินิกเสริมความงาม')
    expect((th.logo as Media).filename).toMatch(/^logo-vsq-/)
    expect(th.ui).toMatchObject({ backLabel: 'ย้อนกลับ', clearLabel: 'ล้างข้อมูล', submitLabel: 'ตกลง', noResultText: 'ไม่พบรีวิวที่ค้นหา', searchPrefix: 'ค้นหา: ' })
    expect(cn.ui).toMatchObject({ backLabel: 'Go Back', clearLabel: '清除', submitLabel: '确认', noResultText: '未找到相关案例' })
  })
  it('writes the default title and description in Thai only', async () => {
    // Settings survive resetDb, so earlier runs may have left other languages; clear them, then import again.
    for (const locale of ['en', 'cn'] as const) {
      await payload.updateGlobal({ slug: 'site-settings', locale, fallbackLocale: false, data: { metaTitle: null, metaDescription: null } })
    }
    await importSettings(payload, site, media, out)
    for (const locale of ['en', 'cn'] as const) {
      const settings = await payload.findGlobal({ slug: 'site-settings', locale, fallbackLocale: false, depth: 0 })
      expect([settings.metaTitle ?? null, settings.metaDescription ?? null]).toEqual([null, null])
    }
  })
  it('converts legacy links', () => {
    expect(toNewLink({ href: 'mailto:a@b.c', newTab: false }, site, index)).toBeNull()
    expect(toNewLink({ href: '/coolyag/nope/', newTab: false }, site, index)).toBeNull()
    expect(toNewLink({ href: '/coolyag/en/position/back/', newTab: false }, site, index)).toMatchObject({ type: 'internal', page: { relationTo: 'position-pages' } })
  })
})
