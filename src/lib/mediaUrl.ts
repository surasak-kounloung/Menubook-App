import type { Media } from '@/payload-types'

export const MEDIA_URL_PREFIX = '/media/'
export type ImageSlot = 'slide' | 'thumb' | 'card'
export type PickedImage = { url: string; width: number; height: number }

const SLIDE_WIDTH = 1200

/** Files live in the document's upload-date folder; an old document with no prefix keeps the flat URL. */
function toPicked(prefix: string | null | undefined, filename: string, width?: number | null, height?: number | null): PickedImage {
  const folder = prefix ? prefix + '/' : ''
  return { url: MEDIA_URL_PREFIX + folder + encodeURIComponent(filename), width: width ?? 0, height: height ?? 0 }
}

export function pickImage(media: Media | number | string | null | undefined, slot: ImageSlot): PickedImage | null {
  if (!media || typeof media !== 'object' || !media.filename) return null

  const original = toPicked(media.prefix, media.filename, media.width, media.height)
  const slideFromRules = (): PickedImage => {
    if (media.mimeType === 'image/webp' && (media.width ?? 0) <= SLIDE_WIDTH) return original
    const s = media.sizes?.slide
    return s?.filename ? toPicked(media.prefix, s.filename, s.width, s.height) : original
  }

  if (slot === 'slide') return slideFromRules()
  const s = media.sizes?.[slot]
  return s?.filename ? toPicked(media.prefix, s.filename, s.width, s.height) : slideFromRules()
}
