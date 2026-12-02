import type { Payload } from 'payload'
import sharp from 'sharp'

import type { Media } from '@/payload-types'

// Windows: libvips keeps files open while cached, which makes resetDb's cleanup fail with EBUSY.
sharp.cache(false)

type MakeImageOptions = {
  width: number
  height: number
  format: 'jpeg' | 'png' | 'webp' | 'gif'
  alpha?: boolean
  seed?: number
}

// Smallest valid GIF (1x1); the seed goes into the comment-free pixel colour table.
function tinyGif(seed: number): Buffer {
  const r = seed & 0xff
  return Buffer.from([
    0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x01, 0x00, 0x01, 0x00, 0x80, 0x00, 0x00, r, 0x00, 0x00, 0xff, 0xff,
    0xff, 0x2c, 0x00, 0x00, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0x02, 0x02, 0x44, 0x01, 0x00, 0x3b,
  ])
}

/** Builds a synthetic image in memory; different seeds give different bytes. */
export async function makeImage({ width, height, format, alpha = false, seed = 0 }: MakeImageOptions): Promise<Buffer> {
  if (format === 'gif') return tinyGif(seed)
  const channels = alpha ? 4 : 3
  const raw = Buffer.alloc(width * height * channels)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * channels
      raw[i] = (x * 255) / width + seed * 37
      raw[i + 1] = (y * 255) / height + seed * 91
      raw[i + 2] = (seed * 53 + x + y) % 256
      if (alpha) raw[i + 3] = x < width / 2 ? 255 : 128
    }
  }
  return sharp(raw, { raw: { width, height, channels } })
    .toFormat(format)
    .toBuffer()
}

export async function uploadImage(payload: Payload, name: string, data: Buffer, mimetype: string): Promise<Media> {
  return payload.create({
    collection: 'media',
    data: { alt: name },
    file: { data, mimetype, name, size: data.length },
  })
}
