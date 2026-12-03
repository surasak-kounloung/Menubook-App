import type { Payload } from 'payload'

import type { Locale } from '@/lib/urls'
import { DEFAULT_UI } from '../constants'
import type { LegacySite, SitePage } from '../legacy/types'
import type { Collector } from '../report'
import { dbId } from './links'
import type { MediaImporter } from './media'

const DEFAULT_SITE_URL = 'https://menubook.example.com'
/** The site-wide values come from the Thai home page of the root book. */
const HEAD_PAGE = '/'

type PageOf<K extends SitePage['kind']> = Extract<SitePage, { kind: K }>

/** Logo, favicon, share image, site URL, default title and description (Thai), and the UI texts of every language. */
export async function importSettings(payload: Payload, site: LegacySite, media: MediaImporter, out: Collector): Promise<void> {
  const { head } = site
  const images: { logo?: number; favicon?: number; ogImage?: number } = {}
  const fields = [
    ['logo', 'โลโก้', head.logo],
    ['favicon', 'favicon', head.favicon],
    ['ogImage', 'รูปสำหรับแชร์', head.ogImage],
  ] as const
  for (const [field, label, ref] of fields) {
    if (ref === null) continue
    const id = await media.get(ref)
    if (id === null) out.skip('site-image', HEAD_PAGE, `${label} (${field}): หาไฟล์รูป ${ref} ไม่เจอ หรือคลังรูปไม่รับไฟล์นี้`)
    else images[field] = dbId(id)
  }

  await payload.updateGlobal({
    slug: 'site-settings',
    locale: 'th',
    data: {
      ...images,
      siteUrl: head.canonical?.replace(/\/+$/, '') || DEFAULT_SITE_URL,
      metaTitle: head.title,
      metaDescription: head.description,
      ui: uiTexts(site, 'th'),
    },
    overrideAccess: true,
  })
  for (const locale of ['en', 'cn'] as const) {
    // A global update keeps the fields it is not given as it reads them, so without `fallbackLocale: false`
    // the Thai title and description would be copied into this language.
    await payload.updateGlobal({ slug: 'site-settings', locale, fallbackLocale: false, data: { ui: uiTexts(site, locale) }, overrideAccess: true })
  }
}

/** `DEFAULT_UI`, replaced by what the legacy pages of that language say: the first position page, and the reviews page of the root book. */
function uiTexts(site: LegacySite, locale: Locale): (typeof DEFAULT_UI)[Locale] {
  const ui = { ...DEFAULT_UI[locale] }
  const position = site.books
    .flatMap((book) => book.pages)
    .find((page): page is PageOf<'position'> => page.kind === 'position' && page.content[locale] !== undefined)
  const reviews = site.books
    .find((book) => book.isRoot)
    ?.pages.find((page): page is PageOf<'reviews'> => page.kind === 'reviews' && page.content[locale] !== undefined)
  ui.backLabel = position?.content[locale]?.backLabel || ui.backLabel
  ui.clearLabel = reviews?.content[locale]?.clearLabel || ui.clearLabel
  ui.submitLabel = reviews?.content[locale]?.submitLabel || ui.submitLabel
  return ui
}
