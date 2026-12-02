import type { Media } from '@/payload-types'

export const MEDIA_URL_PREFIX = '/media/'
export type ImageSlot = 'slide' | 'thumb' | 'card'
export type PickedImage = { url: string; width: number; height: number }

const SLIDE_WIDTH = 1200

function toPicked(filename: string, width?: number | null, height?: number | null): PickedImage {
  return { url: MEDIA_URL_PREFIX + encodeURIComponent(filename), width: width ?? 0, height: height ?? 0 }
}

export function pickImage(media: Media | number | string | null | undefined, slot: ImageSlot): PickedImage | null {
  if (!media || typeof media !== 'object' || !media.filename) return null

  const original = toPicked(media.filename, media.width, media.height)
  const slideFromRules = (): PickedImage => {
    if (media.mimeType === 'image/webp' && (media.width ?? 0) <= SLIDE_WIDTH) return original
    const s = media.sizes?.slide
    return s?.filename ? toPicked(s.filename, s.width, s.height) : original
  }

  if (slot === 'slide') return slideFromRules()
  const s = media.sizes?.[slot]
  return s?.filename ? toPicked(s.filename, s.width, s.height) : slideFromRules()
}
