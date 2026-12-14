import type { Payload } from 'payload'

import { ADMIN_ROUTE } from '@/lib/adminRoute'
import { pickImage } from '@/lib/mediaUrl'
import type { Media, User } from '@/payload-types'

export type SlidePageOverview = {
  id: number | string
  title: string
  href: string
  counts: { code: string; label: string; count: number }[]
  coverUrl: string | null
  updatedAt: string
}

type RawSlide = { image?: number | string | Media | null; visible?: boolean | null }
type SlidesByLocale = Record<string, RawSlide[] | null | undefined>

const idOf = (image: RawSlide['image']): number | string | null =>
  image == null ? null : typeof image === 'object' ? image.id : image

/** Every slide page with its slide count per language and a cover; the user's own access rules apply. */
export async function loadSlidePagesOverview(payload: Payload, user: User): Promise<SlidePageOverview[]> {
  const { docs } = await payload.find({
    collection: 'slide-pages',
    locale: 'all',
    depth: 0,
    overrideAccess: false,
    user,
    sort: 'createdAt',
    pagination: false,
  })

  const locales = payload.config.localization ? payload.config.localization.locales : []
  const coverIds = docs.map((doc) => {
    const thai = ((doc.slides as unknown as SlidesByLocale | undefined)?.th ?? []).find((s) => s.visible !== false && idOf(s.image) != null)
    return thai ? idOf(thai.image) : null
  })

  const wanted = [...new Set(coverIds.filter((id): id is number | string => id != null))]
  const media = new Map<number | string, Media>()
  if (wanted.length > 0) {
    const found = await payload.find({
      collection: 'media',
      where: { id: { in: wanted } },
      depth: 0,
      pagination: false,
      overrideAccess: false,
      user,
    })
    for (const doc of found.docs) media.set(doc.id, doc)
  }

  return docs.map((doc, index) => {
    const slides = (doc.slides ?? {}) as unknown as SlidesByLocale
    const coverId = coverIds[index]
    const title = doc.title as unknown
    return {
      id: doc.id,
      title: typeof title === 'string' ? title : String((title as Record<string, string> | null)?.th ?? doc.id),
      href: `${ADMIN_ROUTE}/collections/slide-pages/${doc.id}`,
      counts: locales.map((locale) => ({
        code: locale.code,
        label: typeof locale.label === 'string' ? locale.label : locale.code,
        count: slides[locale.code]?.length ?? 0,
      })),
      coverUrl: coverId != null ? (pickImage(media.get(coverId), 'thumb')?.url ?? null) : null,
      updatedAt: doc.updatedAt,
    }
  })
}
