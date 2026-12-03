import type { Payload } from 'payload'

import { LOCALES, type Locale } from '@/lib/urls'
import type { Book } from '@/payload-types'
import { BOOK_NAMES } from '../constants'
import type { LegacyHome, LegacySite } from '../legacy/types'
import type { Collector } from '../report'
import { dbId, legacyUrlPath, pageKey, toLinkData, toNewLink, type PageIndex } from './links'
import type { MediaImporter } from './media'

type HomeData = NonNullable<Book['home']>
type NavData = NonNullable<Book['nav']>
type MenuButtonData = NonNullable<HomeData['menuButtons']>[number]

/**
 * Creates the books with their banners and backgrounds, and registers each book's home in `index`.
 * Navigation and menu buttons are written by `importBookLinks`, once the pages they lead to exist.
 */
export async function importBooks(payload: Payload, site: LegacySite, media: MediaImporter, out: Collector, index: PageIndex): Promise<void> {
  for (const book of site.books) {
    const homes = new Map<Locale, HomeData>()
    for (const locale of LOCALES) {
      const home = book.home[locale]
      if (home) homes.set(locale, await homeImages(home, legacyUrlPath(book, locale, 'home', null), media, out))
    }
    const th = homes.get('th')
    const doc = await payload.create({
      collection: 'books',
      locale: 'th',
      data: { name: BOOK_NAMES[book.slug] ?? book.slug, slug: book.slug, isRoot: book.isRoot, homeLayout: book.layout, ...(th ? { home: th } : {}) },
      overrideAccess: true,
    })
    index.set(pageKey(book.slug, 'home', null), { relationTo: 'books', id: doc.id })
    for (const locale of ['en', 'cn'] as const) {
      const home = homes.get(locale)
      if (home) await payload.update({ collection: 'books', id: doc.id, locale, data: { home }, overrideAccess: true })
    }
  }
}

async function homeImages(home: LegacyHome, where: string, media: MediaImporter, out: Collector): Promise<HomeData> {
  const banners: NonNullable<HomeData['banners']> = []
  for (const ref of home.banners) {
    const image = await imageOrSkip(ref, 'banner', where, media, out)
    if (image !== null) banners.push({ image })
  }
  const data: HomeData = { banners }
  if (home.background !== null) {
    const background = await imageOrSkip(home.background, 'background', where, media, out)
    if (background !== null) data.background = background
  }
  return data
}

/** Writes the whole navigation and the whole list of menu buttons of every book, in each language its home page has. */
export async function importBookLinks(payload: Payload, site: LegacySite, media: MediaImporter, out: Collector, index: PageIndex): Promise<void> {
  for (const book of site.books) {
    const target = index.get(pageKey(book.slug, 'home', null))
    if (!target) throw new Error(`book "${book.slug}" must be imported before its links`)
    for (const locale of LOCALES) {
      const home = book.home[locale]
      if (!home) continue
      const where = legacyUrlPath(book, locale, 'home', null)

      const nav: NavData = []
      for (const item of book.nav[locale] ?? []) {
        const link = toNewLink(item.link, site, index)
        if (link) nav.push({ label: item.label, link: toLinkData(link) })
        else out.skip('nav-item', where, `"${item.label}" leads to ${item.link.href}, which is neither an imported page nor an http(s) URL`)
      }

      const menuButtons: MenuButtonData[] = []
      for (const button of home.menuButtons) {
        const link = toNewLink(button.link, site, index)
        if (!link) {
          out.skip('menu-button', where, `button ${button.image} leads to ${button.link.href}, which is neither an imported page nor an http(s) URL`)
          continue
        }
        const image = await imageOrSkip(button.image, 'menu-button', where, media, out)
        if (image === null) continue
        menuButtons.push({
          image,
          ...(button.label !== null ? { label: button.label } : {}),
          ...(button.labelAccent !== null ? { labelAccent: button.labelAccent } : {}),
          link: toLinkData(link),
        })
      }

      await payload.update({ collection: 'books', id: dbId(target.id), locale, data: { nav, home: { menuButtons } }, overrideAccess: true })
    }
  }
}

/** The media id of a legacy image, or null after recording why it was skipped. */
export async function imageOrSkip(ref: string, what: string, where: string, media: MediaImporter, out: Collector): Promise<number | null> {
  const id = ref === '' ? null : await media.get(ref)
  if (id === null) out.skip(what, where, ref === '' ? 'the legacy page shows no image here' : `image ${ref} is missing or was refused by the media library`)
  return id === null ? null : dbId(id)
}
