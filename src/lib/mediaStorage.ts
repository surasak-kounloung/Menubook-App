import { mkdir, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'

import type { Adapter } from '@payloadcms/plugin-cloud-storage/types'
import { getFilePrefix } from '@payloadcms/plugin-cloud-storage/utilities'

import { mediaDir } from './mediaDir'
import { mediaFilePath } from './mediaFolder'
import { mediaFileResponse } from './mediaResponse'

const errorCode = (error: unknown) => (error as NodeJS.ErrnoException).code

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
    const prefix = await getFilePrefix({ collection, doc, filename, prefixQueryParam: params.prefix, req })
    return mediaFileResponse(mediaFilePath(mediaDir(), prefix, filename), filename, true)
  },
})
