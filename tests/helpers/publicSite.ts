import type { Payload } from 'payload'

import { APPEND_REVIEW } from '@/lib/reviewOrder'
import { DEFAULT_UI } from '@/lib/uiDefaults'
import type { Book, Media } from '@/payload-types'

import { makeImage, uploadImage } from './images'
import { createBook } from './testPayload'

export type SeededSite = {
  media: Record<string, Media>
  books: { main: Book; coolyag: Book; picolaser: Book }
  categories: { undereye: string; temple: string; jaw: string; vitamin: string; pico: string }
  pages: {
    promotion: string
    coolPromotion: string
    knowledge: string
    picoPromotion: string
    reviews: string
    picoReviews: string
    armpits: string
    back: string
    form: string
  }
  /** R1..R6 in order, then P1. */
  reviews: string[]
}

type Format = 'jpeg' | 'png' | 'webp'
type ImageSpec = [name: string, width: number, height: number, format: Format, alpha?: boolean]

const IMAGES: ImageSpec[] = [
  ['logo.png', 400, 112, 'png', true],
  ['og.jpg', 370, 277, 'jpeg'],
  ['banner-1.jpg', 1024, 317, 'jpeg'],
  ['banner-2.jpg', 1024, 317, 'jpeg'],
  ['bg-main.jpg', 1200, 1600, 'jpeg'],
  ['bg-cool.jpg', 1200, 1700, 'jpeg'],
  ['btn-a.png', 500, 300, 'png', true],
  ['btn-b.png', 500, 300, 'png', true],
  ['btn-c.png', 500, 300, 'png', true],
  ...[1, 2, 3, 4, 5, 6].map((n): ImageSpec => [`slide-${n}.webp`, 1200, 1920, 'webp']),
  ...[1, 2, 3, 4, 5, 6].map((n): ImageSpec => [`card-${n}.jpg`, 1040, 1040, 'jpeg']),
  ['popup-1.jpg', 1040, 1040, 'jpeg'],
  ['popup-2.jpg', 1040, 1040, 'jpeg'],
  ['pos-armpits-th.webp', 1200, 1920, 'webp'],
  ['pos-armpits-en.webp', 1200, 1920, 'webp'],
  ['pos-back-th.webp', 1200, 1920, 'webp'],
]

const MIME: Record<Format, string> = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }
const FORM_URL = 'https://docs.google.com/forms/d/TEST/viewform'
const ALL = ['th', 'en', 'cn'] as const

type Target = { relationTo: 'books' | 'slide-pages' | 'review-pages' | 'position-pages' | 'form-pages'; value: number }
const internal = (relationTo: Target['relationTo'], value: number) => ({ type: 'internal' as const, page: { relationTo, value } })
const external = (url: string) => ({ type: 'external' as const, url, newTab: true })

/**
 * Writes the data the public-page tests read: three books (main, coolyag, picolaser) with menus, home pages, slide, review,
 * position and form pages, categories and reviews, in Thai with English (and some Chinese) texts. Needs an emptied database.
 */
export async function seedPublicSite(payload: Payload): Promise<SeededSite> {
  const media: Record<string, Media> = {}
  for (const [i, [name, width, height, format, alpha]] of IMAGES.entries()) {
    media[name] = await uploadImage(payload, name, await makeImage({ width, height, format, alpha, seed: i + 1 }), MIME[format])
  }
  const m = (name: string): number => media[name].id

  // Books first, without menus and buttons: those link to pages that do not exist yet.
  const main = await createBook(payload, 'main', { isRoot: true, homeLayout: 'main' })
  const coolyag = await createBook(payload, 'coolyag', { homeLayout: 'coolyag' })
  const picolaser = await createBook(payload, 'picolaser', { homeLayout: 'picolaser' })

  const category = async (book: Book, code: string, th: string, en: string): Promise<number> => {
    const doc = await payload.create({ collection: 'review-categories', locale: 'th', data: { book: book.id, code, label: th }, overrideAccess: true })
    await payload.update({ collection: 'review-categories', id: doc.id, locale: 'en', data: { label: en }, overrideAccess: true })
    return doc.id
  }
  const undereye = await category(main, 'filler-undereye', 'ฟิลเลอร์ใต้ตา', 'Under-eye filler')
  const temple = await category(main, 'filler-temple', 'ฟิลเลอร์ขมับ', 'Temple filler')
  const jaw = await category(main, 'botox-jaw', 'โบท็อกซ์ลดกราม', 'Jaw botox')
  const vitamin = await category(main, 'vitamin', 'ดริปวิตามิน', 'Vitamin drip')
  const pico = await category(picolaser, 'pico', 'พิโคเลเซอร์', 'Pico laser')

  const slidePage = async (book: Book, slug: string, th: unknown[], en?: unknown[], title?: string): Promise<number> => {
    const doc = await payload.create({
      collection: 'slide-pages',
      locale: 'th',
      data: { book: book.id, slug, locales: [...ALL], ...(title ? { meta: { title } } : {}), slides: th as never },
      overrideAccess: true,
    })
    if (en) await payload.update({ collection: 'slide-pages', id: doc.id, locale: 'en', data: { slides: en as never }, overrideAccess: true })
    return doc.id
  }
  const slide = (name: string, extra: object = {}) => ({ image: m(name), visible: true, ...extra })

  const promotion = await slidePage(
    main,
    'promotion',
    [slide('slide-1.webp'), slide('slide-2.webp'), slide('slide-3.webp', { visible: false }), { visible: true }, slide('slide-5.webp'), slide('slide-6.webp')],
    [slide('slide-6.webp'), slide('slide-5.webp')],
    'โปรโมชั่นเดือนนี้',
  )
  const coolPromotion = await slidePage(coolyag, 'promotion', [slide('slide-1.webp'), slide('slide-2.webp')], [slide('slide-1.webp'), slide('slide-2.webp')])
  const picoPromotion = await slidePage(picolaser, 'promotion', [slide('slide-1.webp')], [slide('slide-1.webp')])

  const positionPage = async (slug: string, th: string, en?: string): Promise<number> => {
    const doc = await payload.create({
      collection: 'position-pages',
      locale: 'th',
      data: { book: coolyag.id, slug, locales: [...ALL], image: m(th) },
      overrideAccess: true,
    })
    if (en) await payload.update({ collection: 'position-pages', id: doc.id, locale: 'en', data: { image: m(en) }, overrideAccess: true })
    return doc.id
  }
  const armpits = await positionPage('armpits', 'pos-armpits-th.webp', 'pos-armpits-en.webp')
  const back = await positionPage('back', 'pos-back-th.webp')

  // Hotspots link to the position pages, so this page comes after them.
  const hotspots = [
    { link: internal('position-pages', armpits), x: 102, y: 180, width: 282, height: 282 },
    { link: internal('position-pages', back), x: 102, y: 1556, width: 282, height: 282 },
  ]
  const knowledgeSlides = [slide('slide-1.webp'), slide('slide-2.webp', { hotspots })]
  const knowledge = await slidePage(coolyag, 'knowledge', knowledgeSlides, knowledgeSlides)

  const reviewPage = async (
    book: Book,
    slug: string,
    heading: { th: string; en?: string },
    groups: Array<{ th: string; en?: string; twoColumn: boolean; categories: number[] }>,
  ): Promise<number> => {
    const doc = await payload.create({
      collection: 'review-pages',
      locale: 'th',
      data: {
        book: book.id,
        slug,
        locales: [...ALL],
        heading: heading.th,
        filterGroups: groups.map((g) => ({ label: g.th, twoColumn: g.twoColumn, categories: g.categories })),
      },
      overrideAccess: true,
    })
    if (heading.en) {
      // The rows keep their ids so that the English labels land on the same groups.
      const rows = (await payload.findByID({ collection: 'review-pages', id: doc.id, locale: 'th', depth: 0, overrideAccess: true })).filterGroups ?? []
      await payload.update({
        collection: 'review-pages',
        id: doc.id,
        locale: 'en',
        data: {
          heading: heading.en,
          filterGroups: rows.map((row, i) => ({ id: row.id, label: groups[i].en, twoColumn: groups[i].twoColumn, categories: groups[i].categories })),
        },
        overrideAccess: true,
      })
    }
    return doc.id
  }
  const reviewsPage = await reviewPage(main, 'reviews', { th: 'รีวิว จากผู้รับบริการจริง', en: 'Real reviews from our clients' }, [
    { th: 'โปรแกรมฉีดฟิลเลอร์', en: 'Filler', twoColumn: true, categories: [undereye, temple] },
    { th: 'โปรแกรมฉีดโบท็อกซ์', en: 'Botox', twoColumn: false, categories: [jaw] },
  ])
  const picoReviewsPage = await reviewPage(picolaser, 'reviews', { th: 'รีวิว Pico' }, [{ th: 'Pico', twoColumn: false, categories: [pico] }])

  const formPage = await payload.create({
    collection: 'form-pages',
    locale: 'th',
    data: {
      book: coolyag.id,
      slug: 'evaluation-form',
      locales: ['th'],
      heading: 'รบกวนประเมินความประทับใจ',
      formActionUrl: 'https://docs.google.com/forms/u/0/d/e/TEST/formResponse',
      fields: [
        { label: 'HN:', entryName: 'entry.657383325', type: 'text' },
        { label: 'พนักงานด้านหน้า', entryName: 'entry.1891674279', type: 'select', options: [{ value: '1' }, { value: '2' }, { value: '3' }] },
      ],
      submitLabel: 'Submit',
      successMessage: 'Your response has been recorded.',
      errorMessage: 'There was an error submitting your response.',
    },
    overrideAccess: true,
  })

  const review = async (
    book: Book,
    n: number,
    categories: number[],
    tags: { th: string[]; en?: string[] },
    opts: { showIn?: Array<'th' | 'en' | 'cn'>; card?: number; popup?: { th?: string; en?: string } } = {},
  ): Promise<number> => {
    const doc = await payload.create({
      collection: 'reviews',
      locale: 'th',
      data: {
        book: book.id,
        ...(opts.showIn ? { showIn: opts.showIn } : {}),
        categories,
        tags: tags.th.map((text) => ({ text })),
        cardImage: m(`card-${opts.card ?? n}.jpg`),
        ...(opts.popup?.th ? { popupImage: m(opts.popup.th) } : {}),
        alt: `รีวิว ${n}`,
      },
      // Seeded in display order: append, do not put each one on top.
      context: { [APPEND_REVIEW]: true },
      overrideAccess: true,
    })
    if (tags.en || opts.popup?.en) {
      await payload.update({
        collection: 'reviews',
        id: doc.id,
        locale: 'en',
        data: {
          ...(tags.en ? { tags: tags.en.map((text) => ({ text })) } : {}),
          ...(opts.popup?.en ? { popupImage: m(opts.popup.en) } : {}),
        },
        overrideAccess: true,
      })
    }
    return doc.id
  }
  const reviews = [
    await review(main, 1, [undereye], { th: ['ฟิลเลอร์ใต้ตา'], en: ['Under-eye filler'] }, { popup: { th: 'popup-1.jpg', en: 'popup-2.jpg' } }),
    await review(main, 2, [temple], { th: ['ฟิลเลอร์ขมับ (C++)'], en: ['Temple filler'] }),
    await review(main, 3, [jaw], { th: ['โบท็อกซ์ลดกราม', 'ปรับรูปหน้า'] }),
    await review(main, 4, [vitamin], { th: ['ดริปวิตามิน'] }),
    await review(main, 5, [undereye], { th: ['ซ่อน'] }, { showIn: [] }),
    await review(main, 6, [undereye, jaw], { th: ['Filler ใต้ตา'] }),
    await review(picolaser, 1, [pico], { th: ['พิโค'] }),
    await review(main, 7, [vitamin], { th: ['เฉพาะภาษาอังกฤษ'], en: ['English only'] }, { showIn: ['en'], card: 4 }),
  ]

  // Settings.
  await payload.updateGlobal({
    slug: 'site-settings',
    locale: 'th',
    data: {
      logo: m('logo.png'),
      ogImage: m('og.jpg'),
      metaTitle: 'เมนูบุ๊ก วีสแควร์',
      metaDescription: 'คำอธิบายเริ่มต้น',
      ui: { ...DEFAULT_UI.th, searchPrefix: '' },
    },
    overrideAccess: true,
  })
  await payload.updateGlobal({
    slug: 'site-settings',
    locale: 'en',
    fallbackLocale: false,
    data: { metaTitle: 'Menubook V Square', metaDescription: 'Default description', ui: DEFAULT_UI.en },
    overrideAccess: true,
  })

  // Menus and buttons, now that every page exists.
  const nav = (items: Array<[string, ReturnType<typeof internal> | ReturnType<typeof external>]>) => items.map(([label, link]) => ({ label, link }))
  const button = (name: string, link: ReturnType<typeof internal> | ReturnType<typeof external>, label = '', labelAccent = '') => ({
    image: m(name),
    label,
    labelAccent,
    link,
  })

  await payload.update({
    collection: 'books',
    id: main.id,
    locale: 'th',
    data: {
      nav: nav([
        ['หน้าแรก', internal('books', main.id)],
        ['โปรโมชั่น', internal('slide-pages', promotion)],
        ['รีวิว Before - After', internal('review-pages', reviewsPage)],
      ]),
      home: {
        banners: [{ image: m('banner-1.jpg') }, { image: m('banner-2.jpg') }],
        background: m('bg-main.jpg'),
        menuButtons: [button('btn-a.png', internal('slide-pages', promotion)), button('btn-b.png', internal('review-pages', reviewsPage))],
      },
    },
    overrideAccess: true,
  })
  await payload.update({
    collection: 'books',
    id: main.id,
    locale: 'en',
    data: {
      nav: nav([
        ['Home', internal('books', main.id)],
        ['Promotion', internal('slide-pages', promotion)],
        ['Reviews', internal('review-pages', reviewsPage)],
      ]),
      home: { banners: [{ image: m('banner-2.jpg') }], menuButtons: [button('btn-a.png', internal('slide-pages', promotion))] },
    },
    overrideAccess: true,
  })
  await payload.update({
    collection: 'books',
    id: main.id,
    locale: 'cn',
    data: {
      nav: nav([
        ['首页', internal('books', main.id)],
        ['促销', internal('slide-pages', promotion)],
        ['评论', internal('review-pages', reviewsPage)],
      ]),
    },
    overrideAccess: true,
  })

  await payload.update({
    collection: 'books',
    id: coolyag.id,
    locale: 'th',
    data: {
      nav: nav([
        ['หน้าแรก', internal('books', coolyag.id)],
        ['โปรโมชั่น', internal('slide-pages', coolPromotion)],
        ['แบบประเมิน', external(FORM_URL)],
        ['ความรู้เรื่องเลเซอร์ขน', internal('slide-pages', knowledge)],
      ]),
      home: {
        background: m('bg-cool.jpg'),
        menuButtons: [
          button('btn-a.png', internal('slide-pages', coolPromotion)),
          button('btn-b.png', external(FORM_URL)),
          button('btn-c.png', internal('slide-pages', knowledge)),
        ],
      },
    },
    overrideAccess: true,
  })
  await payload.update({
    collection: 'books',
    id: coolyag.id,
    locale: 'en',
    data: {
      nav: nav([
        ['Home', internal('books', coolyag.id)],
        ['Promotion', internal('slide-pages', coolPromotion)],
        ['Evaluation', external(FORM_URL)],
        ['Knowledge', internal('slide-pages', knowledge)],
      ]),
    },
    overrideAccess: true,
  })

  await payload.update({
    collection: 'books',
    id: picolaser.id,
    locale: 'th',
    data: {
      nav: nav([
        ['หน้าแรก', internal('books', picolaser.id)],
        ['โปรโมชั่น', internal('slide-pages', picoPromotion)],
        ['รีวิว', internal('review-pages', picoReviewsPage)],
      ]),
      home: {
        menuButtons: [
          button('btn-a.png', internal('slide-pages', picoPromotion), 'โปรโมชั่น', 'พิเศษ'),
          button('btn-b.png', internal('review-pages', picoReviewsPage), 'รีวิว ', 'Before-After'),
        ],
      },
    },
    overrideAccess: true,
  })

  const reload = (id: number) => payload.findByID({ collection: 'books', id, locale: 'th', depth: 0, overrideAccess: true })
  return {
    media,
    books: { main: await reload(main.id), coolyag: await reload(coolyag.id), picolaser: await reload(picolaser.id) },
    categories: { undereye: String(undereye), temple: String(temple), jaw: String(jaw), vitamin: String(vitamin), pico: String(pico) },
    pages: {
      promotion: String(promotion),
      coolPromotion: String(coolPromotion),
      knowledge: String(knowledge),
      picoPromotion: String(picoPromotion),
      reviews: String(reviewsPage),
      picoReviews: String(picoReviewsPage),
      armpits: String(armpits),
      back: String(back),
      form: String(formPage.id),
    },
    reviews: reviews.map(String),
  }
}
