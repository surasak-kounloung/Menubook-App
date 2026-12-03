import type { Payload } from 'payload'

import type { Locale } from '@/lib/urls'
import type { SlidePage } from '@/payload-types'
import type { LegacySite, LegacySlide, SiteBook, SitePage } from '../legacy/types'
import type { Collector } from '../report'
import { imageOrSkip } from './books'
import { dbId, legacyUrlPath, pageKey, toLinkData, toNewLink, type PageIndex } from './links'
import type { MediaImporter } from './media'

type Run = { payload: Payload; site: LegacySite; media: MediaImporter; out: Collector; index: PageIndex }
type PageOf<K extends SitePage['kind']> = Extract<SitePage, { kind: K }>
type SlideData = NonNullable<SlidePage['slides']>[number]
type HotspotData = NonNullable<SlideData['hotspots']>[number]

const OTHER_LOCALES = ['en', 'cn'] as const

/**
 * Creates the position, form and slide pages of every book, in that order, so that the links on slides
 * find the pages they lead to. Each page is registered in `index`. Reviews pages are not imported here.
 */
export async function importPages(payload: Payload, site: LegacySite, media: MediaImporter, out: Collector, index: PageIndex): Promise<void> {
  const run: Run = { payload, site, media, out, index }
  for (const [book, page] of pagesOf(site, 'position')) await importPosition(run, book, page)
  for (const [book, page] of pagesOf(site, 'form')) await importForm(run, book, page)
  for (const [book, page] of pagesOf(site, 'slides')) await importSlides(run, book, page)
}

function pagesOf<K extends SitePage['kind']>(site: LegacySite, kind: K): Array<[SiteBook, PageOf<K>]> {
  return site.books.flatMap((book) =>
    book.pages.filter((page): page is PageOf<K> => page.kind === kind).map((page): [SiteBook, PageOf<K>] => [book, page]),
  )
}

function bookId(index: PageIndex, book: SiteBook): number {
  const found = index.get(pageKey(book.slug, 'home', null))
  if (!found) throw new Error(`book "${book.slug}" must be imported before its pages`)
  return dbId(found.id)
}

/** One image per language; a language whose image is missing gets none. */
async function importPosition({ payload, media, out, index }: Run, book: SiteBook, page: PageOf<'position'>): Promise<void> {
  const images = new Map<Locale, number>()
  for (const locale of page.locales) {
    const content = page.content[locale]
    if (!content) continue
    const image = await imageOrSkip(content.image, 'position-image', legacyUrlPath(book, locale, 'position', page.slug), media, out)
    if (image !== null) images.set(locale, image)
  }
  const th = images.get('th')
  const doc = await payload.create({
    collection: 'position-pages',
    locale: 'th',
    data: { book: bookId(index, book), slug: page.slug, locales: page.locales, ...(th !== undefined ? { image: th } : {}) },
    overrideAccess: true,
  })
  for (const locale of OTHER_LOCALES) {
    const image = images.get(locale)
    if (image !== undefined) await payload.update({ collection: 'position-pages', id: doc.id, locale, data: { image }, overrideAccess: true })
  }
  index.set(pageKey(book.slug, 'position', page.slug), { relationTo: 'position-pages', id: doc.id })
}

/** The legacy form exists in Thai only: its texts are written in the first language the page has, which is Thai. */
async function importForm({ payload, index }: Run, book: SiteBook, page: PageOf<'form'>): Promise<void> {
  const locale = page.locales[0]
  const form = page.content[locale]
  if (!form) throw new Error(`form page "${page.slug}" of book "${book.slug}" has no content`)
  const doc = await payload.create({
    collection: 'form-pages',
    locale,
    data: {
      book: bookId(index, book),
      slug: page.slug,
      locales: page.locales,
      heading: form.heading,
      formActionUrl: form.actionUrl,
      fields: form.fields.map((field) => ({
        label: field.label,
        entryName: field.entryName,
        type: field.type,
        options: field.options.map((value) => ({ value })),
      })),
      submitLabel: form.submitLabel,
      successMessage: form.successMessage,
      errorMessage: form.errorMessage,
    },
    overrideAccess: true,
  })
  index.set(pageKey(book.slug, 'form', page.slug), { relationTo: 'form-pages', id: doc.id })
}

/** Slides per language; a slide with a missing image is left out, a commented-out one is kept hidden. */
async function importSlides(run: Run, book: SiteBook, page: PageOf<'slides'>): Promise<void> {
  const { payload, media, out, index } = run
  const slidesOf = new Map<Locale, SlideData[]>()
  for (const locale of page.locales) {
    const content = page.content[locale]
    if (!content) continue
    const where = legacyUrlPath(book, locale, 'slides', page.slug)
    const slides: SlideData[] = []
    for (const slide of content) {
      const image = await imageOrSkip(slide.image, 'slide', where, media, out)
      if (image !== null) slides.push({ image, visible: slide.visible, hotspots: hotspotsOf(run, slide, where) })
    }
    slidesOf.set(locale, slides)
  }
  const th = slidesOf.get('th')
  const doc = await payload.create({
    collection: 'slide-pages',
    locale: 'th',
    data: { book: bookId(index, book), slug: page.slug, locales: page.locales, ...(th ? { slides: th } : {}) },
    overrideAccess: true,
  })
  for (const locale of OTHER_LOCALES) {
    const slides = slidesOf.get(locale)
    if (slides) await payload.update({ collection: 'slide-pages', id: doc.id, locale, data: { slides }, overrideAccess: true })
  }
  index.set(pageKey(book.slug, 'slides', page.slug), { relationTo: 'slide-pages', id: doc.id })
}

/** Each link on a slide takes its box from the stylesheet by name; one with no box or no destination is left out. */
function hotspotsOf({ site, out, index }: Run, slide: LegacySlide, where: string): HotspotData[] {
  const hotspots: HotspotData[] = []
  for (const { name, href } of slide.hotspots) {
    const box = Object.hasOwn(site.hotspotBoxes, name) ? site.hotspotBoxes[name] : undefined
    if (!box) {
      out.skip('hotspot', where, `ลิงก์ "${name}" ไปที่ ${href} ไม่มีการกำหนดตำแหน่งใน assets/css/promotion.css`)
      continue
    }
    const link = toNewLink({ href, newTab: false }, site, index)
    if (!link) {
      out.skip('hotspot', where, `ลิงก์ "${name}" ไปที่ ${href} ซึ่งไม่ใช่หน้าที่นำเข้าแล้ว และไม่ใช่ลิงก์ http(s)`)
      continue
    }
    hotspots.push({ link: toLinkData(link), ...box })
  }
  return hotspots
}
