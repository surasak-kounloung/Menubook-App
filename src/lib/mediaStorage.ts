import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'

import type { Adapter } from '@payloadcms/plugin-cloud-storage/types'
import { getFilePrefix } from '@payloadcms/plugin-cloud-storage/utilities'

import { mediaDir } from './mediaDir'
import { mediaFilePath } from './mediaFolder'

// Same content types and caching as the public /media route.
const CONTENT_TYPES: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
}
const CACHE_CONTROL = 'public, max-age=31536000, immutable'

// Errors that mean "no such image for this name"; anything else is a real I/O failure.
const NOT_FOUND_CODES = new Set(['ENOENT', 'ENOTDIR', 'EISDIR', 'ENAMETOOLONG', 'EINVAL'])

const errorCode = (error: unknown) => (error as NodeJS.ErrnoException).code

const notFound = () => new Response(null, { status: 404 })

/**
 * Keeps uploads on the local disk, in `<MEDIA_DIR>/<prefix>/<filename>`. The Media collection sets `prefix`
 * to the Thai upload date, so the same file name can be stored once per day.
 */
export const dateFolderStorage: Adapter = ({ collection }) => ({
  name: 'date-folder',

  handleUpload: async ({ data, file }) => {
    const target = mediaFilePath(mediaDir(), data.prefix, file.filename)
    if (!target) throw new Error(`media: refusing to store "${file.filename}" under prefix "${String(data.prefix)}"`)
    await mkdir(path.dirname(target), { recursive: true })
    await writeFile(target, file.buffer)
  },

  handleDelete: async ({ doc, filename }) => {
    // A path that is not safe cannot point at one of our files, so there is nothing to delete.
    const target = mediaFilePath(mediaDir(), doc.prefix, filename)
    if (!target) return
    try {
      await unlink(target)
    } catch (error) {
      if (errorCode(error) !== 'ENOENT') throw error
    }
  },

  // Answers /api/media/file/<filename> (staff only: Payload checks read access before calling it).
  staticHandler: async (req, { doc, params }) => {
    const { filename } = params
    const contentType = CONTENT_TYPES[path.extname(filename).toLowerCase()]
    if (!contentType) return notFound()

    const prefix = await getFilePrefix({ collection, doc, filename, prefixQueryParam: params.prefix, req })
    const target = mediaFilePath(mediaDir(), prefix, filename)
    if (!target) return notFound()

    let data: Buffer
    try {
      data = await readFile(target)
    } catch (error) {
      if (NOT_FOUND_CODES.has(errorCode(error) ?? '')) return notFound()
      throw error
    }
    return new Response(new Uint8Array(data), {
      headers: { 'Content-Type': contentType, 'Content-Length': String(data.length), 'Cache-Control': CACHE_CONTROL },
    })
  },
})
