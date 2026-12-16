import type { Payload } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'

import { pickImage, type ImageSlot } from '@/lib/mediaUrl'
import { DEFAULT_UI } from '@/lib/uiDefaults'
import { loadPageView } from '@/public/pageView'
import { linkView, loadSiteIndex } from '@/public/siteIndex'
import type { PageView } from '@/public/types'

import { seedPublicSite, type SeededSite } from '../helpers/publicSite'
import { getTestPayload, resetDb } from '../helpers/testPayload'

let payload: Payload
let site: SeededSite

beforeAll(async () => {
  payload = await getTestPayload()
  await resetDb(payload)
  site = await seedPublicSite(payload)
}, 180_000)

async function view<T extends PageView['type']>(url: string, type: T): Promise<Extract<PageView, { type: T }>> {
  const v = await loadPageView(payload, url.split('/').filter(Boolean))
  if (!v || v.type !== type) throw new Error(`expected a ${type} page at ${url}, got ${v?.type ?? 'nothing'}`)
  return v as Extract<PageView, { type: T }>
}
const pick = (name: string, slot: ImageSlot) => pickImage(site.media[name], slot)
const url = (name: string, slot: ImageSlot) => pick(name, slot)?.url

describe('header', () => {
  it('links the logo to the book home of the page language and the language buttons to the same page', async () => {
    const v = await view('/coolyag/en/position/armpits/', 'position')
    expect(v.header.logo?.url).toBe(url('logo.png', 'slide'))
    expect(v.header.homeHref).toBe('/coolyag/en/')
    expect(v.header.languages).toEqual([
      { label: 'TH', href: '/coolyag/position/armpits/', active: false },
      { label: 'EN', href: '/coolyag/en/position/armpits/', active: true },
      { label: 'CN', href: '/coolyag/cn/position/armpits/', active: false },
    ])
  })

  it('sends a language button to the book home when the page is missing in that language', async () => {
    const v = await view('/coolyag/evaluation-form/', 'form')
    expect(v.header.languages.map((l) => l.href)).toEqual(['/coolyag/evaluation-form/', '/coolyag/en/', '/coolyag/cn/'])
  })

  it('builds the nav of the page language and marks the current page', async () => {
    const v = await view('/promotion/', 'slides')
    expect(v.header.nav).toEqual([
      { label: 'หน้าแรก', href: '/', newTab: false, active: false },
      { label: 'โปรโมชั่น', href: '/promotion/', newTab: false, active: true },
      { label: 'รีวิว Before - After', href: '/reviews/', newTab: false, active: false },
    ])
  })

  it('marks the home item when the page is not in the nav', async () => {
    const v = await view('/coolyag/en/position/armpits/', 'position')
    expect(v.header.nav).toEqual([
      { label: 'Home', href: '/coolyag/en/', newTab: false, active: true },
      { label: 'Promotion', href: '/coolyag/en/promotion/', newTab: false, active: false },
      { label: 'Evaluation', href: 'https://docs.google.com/forms/d/TEST/viewform', newTab: true, active: false },
      { label: 'Knowledge', href: '/coolyag/en/knowledge/', newTab: false, active: false },
    ])
  })
})

describe('linkView', () => {
  it('drops a link with no destination and an external link that is not http(s)', async () => {
    const index = await loadSiteIndex(payload)
    expect(linkView(index, { type: 'internal', page: null }, 'th')).toBeNull()
    expect(linkView(index, { type: 'internal', page: { relationTo: 'slide-pages', value: '999999' } }, 'th')).toBeNull()
    expect(linkView(index, { type: 'external', url: 'javascript:alert(1)' }, 'th')).toBeNull()
    expect(linkView(index, null, 'th')).toBeNull()
  })

  it('sends a link to a page missing in the language to that book home in the language', async () => {
    const index = await loadSiteIndex(payload)
    expect(linkView(index, { type: 'internal', page: { relationTo: 'form-pages', value: site.pages.form } }, 'en')).toEqual({
      href: '/coolyag/en/',
      newTab: false,
    })
    expect(linkView(index, { type: 'internal', page: { relationTo: 'books', value: site.books.picolaser.id } }, 'cn')).toEqual({
      href: '/picolaser/cn/',
      newTab: false,
    })
  })
})

describe('home pages', () => {
  it('main: banners, background and buttons of the page language', async () => {
    const v = await view('/', 'home')
    expect(v).toMatchObject({ layout: 'main', bookSlug: 'main', locale: 'th', path: '/' })
    expect(v.banners).toEqual([pick('banner-1.jpg', 'slide'), pick('banner-2.jpg', 'slide')])
    expect(v.background).toEqual(pick('bg-main.jpg', 'slide'))
    expect(v.buttons).toEqual([
      { image: pick('btn-a.png', 'slide'), label: '', labelAccent: '', href: '/promotion/', newTab: false },
      { image: pick('btn-b.png', 'slide'), label: '', labelAccent: '', href: '/reviews/', newTab: false },
    ])
  })

  it('main in English: its own banners and buttons', async () => {
    const v = await view('/en/', 'home')
    expect(v.banners).toEqual([pick('banner-2.jpg', 'slide')])
    expect(v.buttons.map((b) => b.href)).toEqual(['/en/promotion/'])
  })

  it('coolyag: background and an external button in a new tab', async () => {
    const v = await view('/coolyag/', 'home')
    expect(v.layout).toBe('coolyag')
    expect(v.background).toEqual(pick('bg-cool.jpg', 'slide'))
    expect(v.buttons.map((b) => [b.href, b.newTab])).toEqual([
      ['/coolyag/promotion/', false],
      ['https://docs.google.com/forms/d/TEST/viewform', true],
      ['/coolyag/knowledge/', false],
    ])
  })

  it('picolaser: two-part labels and no background', async () => {
    const v = await view('/picolaser/', 'home')
    expect(v.layout).toBe('picolaser')
    expect(v.background).toBeNull()
    expect(v.buttons.map((b) => [b.label, b.labelAccent, b.href])).toEqual([
      ['โปรโมชั่น', 'พิเศษ', '/picolaser/promotion/'],
      ['รีวิว ', 'Before-After', '/picolaser/reviews/'],
    ])
  })
})

describe('slide pages', () => {
  it('lists visible slides that have an image, in order, with slide and thumbnail sizes', async () => {
    const v = await view('/promotion/', 'slides')
    expect(v.slides.map((s) => s.image)).toEqual(['slide-1', 'slide-2', 'slide-5', 'slide-6'].map((n) => pick(`${n}.webp`, 'slide')))
    expect(v.slides.map((s) => s.thumb)).toEqual(['slide-1', 'slide-2', 'slide-5', 'slide-6'].map((n) => pick(`${n}.webp`, 'thumb')))
  })

  it('uses the slides of the page language', async () => {
    const v = await view('/en/promotion/', 'slides')
    expect(v.slides.map((s) => s.image)).toEqual([pick('slide-6.webp', 'slide'), pick('slide-5.webp', 'slide')])
  })

  it('resolves hotspot links in the page language', async () => {
    const v = await view('/coolyag/en/knowledge/', 'slides')
    expect(v.slides[1].hotspots).toEqual([
      { href: '/coolyag/en/position/armpits/', newTab: false, x: 102, y: 180, width: 282, height: 282 },
      { href: '/coolyag/en/position/back/', newTab: false, x: 102, y: 1556, width: 282, height: 282 },
    ])
  })
})

describe('review pages', () => {
  it('lists the visible reviews of the book in order, with category codes, card and popup', async () => {
    const v = await view('/reviews/', 'reviews')
    expect(v.heading).toBe('รีวิว จากผู้รับบริการจริง')
    expect(v.reviews.map((r) => r.tags)).toEqual([
      ['ฟิลเลอร์ใต้ตา'],
      ['ฟิลเลอร์ขมับ (C++)'],
      ['โบท็อกซ์ลดกราม', 'ปรับรูปหน้า'],
      ['ดริปวิตามิน'],
      ['Filler ใต้ตา'],
    ])
    expect(v.reviews[0]).toMatchObject({
      codes: ['filler-undereye'],
      categoryIds: [site.categories.undereye],
      card: pick('card-1.jpg', 'card'),
      popup: pick('popup-1.jpg', 'slide'),
      alt: 'รีวิว 1',
    })
    expect(v.reviews[4].codes).toEqual(['filler-undereye', 'botox-jaw'])
  })

  it('lists a review only on the pages of the languages it shows in', async () => {
    expect((await view('/reviews/', 'reviews')).reviews.map((r) => r.alt)).not.toContain('รีวิว 7')
    expect((await view('/cn/reviews/', 'reviews')).reviews.map((r) => r.alt)).not.toContain('รีวิว 7')
    const en = await view('/en/reviews/', 'reviews')
    expect(en.reviews.at(-1)).toMatchObject({ alt: 'รีวิว 7', tags: ['English only'], card: pick('card-4.jpg', 'card') })
    expect(en.reviews.map((r) => r.alt)).not.toContain('รีวิว 5')
  })

  it('shows the card image in the popup of a review without a popup image', async () => {
    const v = await view('/reviews/', 'reviews')
    expect(v.reviews[1].popup).toEqual(pick('card-2.jpg', 'slide'))
  })

  it('uses the popup of the page language', async () => {
    const v = await view('/en/reviews/', 'reviews')
    expect(v.reviews[0].popup).toEqual(pick('popup-2.jpg', 'slide'))
    expect(v.reviews[0].tags).toEqual(['Under-eye filler'])
  })

  it('builds the filter groups in the page language and leaves out categories in no group', async () => {
    const v = await view('/en/reviews/', 'reviews')
    expect(v.groups).toEqual([
      {
        label: 'Filler',
        twoColumn: true,
        options: [
          { id: site.categories.undereye, label: 'Under-eye filler' },
          { id: site.categories.temple, label: 'Temple filler' },
        ],
      },
      { label: 'Botox', twoColumn: false, options: [{ id: site.categories.jaw, label: 'Jaw botox' }] },
    ])
  })

  it('keeps the reviews of other books out', async () => {
    const v = await view('/picolaser/reviews/', 'reviews')
    expect(v.reviews.map((r) => r.tags)).toEqual([['พิโค']])
  })
})

describe('position and form pages', () => {
  it('position: the image of the page language, falling back to Thai', async () => {
    expect((await view('/coolyag/en/position/armpits/', 'position')).image).toEqual(pick('pos-armpits-en.webp', 'slide'))
    expect((await view('/coolyag/cn/position/armpits/', 'position')).image).toEqual(pick('pos-armpits-th.webp', 'slide'))
  })

  it('form: fields and texts', async () => {
    const v = await view('/coolyag/evaluation-form/', 'form')
    expect(v).toMatchObject({
      heading: 'รบกวนประเมินความประทับใจ',
      actionUrl: 'https://docs.google.com/forms/u/0/d/e/TEST/formResponse',
      submitLabel: 'Submit',
      successMessage: 'Your response has been recorded.',
      errorMessage: 'There was an error submitting your response.',
    })
    expect(v.fields).toEqual([
      { id: 'field-1', label: 'HN:', name: 'entry.657383325', type: 'text', options: [] },
      { id: 'field-2', label: 'พนักงานด้านหน้า', name: 'entry.1891674279', type: 'select', options: ['1', '2', '3'] },
    ])
  })
})

describe('meta and UI texts', () => {
  it('takes the title from the page, then from the site settings, in the page language', async () => {
    expect((await view('/promotion/', 'slides')).meta.title).toBe('โปรโมชั่นเดือนนี้')
    expect((await view('/en/', 'home')).meta.title).toBe('Menubook V Square')
    expect((await view('/cn/', 'home')).meta.title).toBe('เมนูบุ๊ก วีสแควร์')
    expect((await view('/en/', 'home')).meta.description).toBe('Default description')
  })

  it('builds the canonical and og image URLs from the site URL', async () => {
    const v = await view('/en/promotion/', 'slides')
    expect(v.meta.canonical).toBe('https://menubook.example.com/en/promotion/')
    expect(v.meta.ogImage?.absoluteUrl).toBe(`https://menubook.example.com${url('og.jpg', 'slide')}`)
  })

  it('UI texts come from the settings and fall back to the defaults of the language', async () => {
    expect((await view('/en/reviews/', 'reviews')).ui).toEqual(DEFAULT_UI.en)
    const th = await view('/reviews/', 'reviews')
    expect(th.ui).toEqual(DEFAULT_UI.th)
    const cn = await view('/cn/reviews/', 'reviews')
    expect(cn.ui.clearLabel).toBe(DEFAULT_UI.th.clearLabel)
    expect(cn.ui.searchPrefix).toBe(DEFAULT_UI.cn.searchPrefix)
  })
})

describe('missing pages', () => {
  it('returns null for paths that name no page', async () => {
    expect(await loadPageView(payload, ['nope'])).toBeNull()
    expect(await loadPageView(payload, ['coolyag', 'en', 'evaluation-form'])).toBeNull()
  })
})
