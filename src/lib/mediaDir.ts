import path from 'path'

/** Absolute folder holding uploaded images: `MEDIA_DIR` when set, otherwise `media` under the project root. */
export function mediaDir(): string {
  return process.env.MEDIA_DIR ? path.resolve(process.env.MEDIA_DIR) : path.resolve(process.cwd(), 'media')
}
