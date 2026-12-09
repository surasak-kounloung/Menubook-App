import type { CollectionConfig } from 'payload'

import { staffOnly } from '@/access/roles'
import { mediaInUseGuard } from '@/hooks/deleteGuards'
import { revalidatePublicAfterChange, revalidatePublicAfterDelete } from '@/hooks/revalidatePublic'
import { hashedFilename } from '@/lib/hashedFilename'
import { mediaDir } from '@/lib/mediaDir'
import { dateFolder } from '@/lib/mediaFolder'

const webp = (quality: number) => ({ format: 'webp' as const, options: { quality } })

// One file per size: <stored original base name>-<size name>.<extension>
const sizeFilename = ({ originalName, sizeName, extension }: { originalName: string; sizeName: string; extension: string }) =>
  `${originalName}-${sizeName}.${extension}`

export const Media: CollectionConfig = {
  slug: 'media',
  labels: { singular: 'รูปภาพ', plural: 'รูปภาพ' },
  admin: { group: 'คลังรูป' },
  // A copy would fetch the file over HTTP (anonymous once CSRF applies) and keep the source's folder.
  disableDuplicate: true,
  // Public pages get the files from the /media route handler; the documents themselves are for staff.
  access: staffOnly,
  hooks: {
    beforeDelete: [mediaInUseGuard],
    afterChange: [revalidatePublicAfterChange],
    afterDelete: [revalidatePublicAfterDelete],
    beforeOperation: [
      ({ args, operation, req }) => {
        if ((operation === 'create' || operation === 'update') && req.file) {
          req.file.name = hashedFilename(req.file.name, req.file.data)
        }
        if ((operation === 'create' || operation === 'update') && args.data) {
          // The storage folder is ours alone: a client can never choose a sub-folder inside it.
          delete args.data._objectKey
          if (operation === 'create' || req.file) {
            // A new file goes into the folder of today's Thai date. Runs before the storage plugin's prefix hook
            // (appended after this one), which keeps the value.
            args.data.prefix = dateFolder(new Date())
          } else {
            // An update without a file keeps the stored folder, whatever the request sends.
            delete args.data.prefix
          }
        }
      },
    ],
  },
  fields: [
    {
      name: 'alt',
      type: 'text',
      label: 'คำอธิบายรูป',
    },
  ],
  upload: {
    // Files are written by the storage plugin (src/lib/mediaStorage.ts); this folder is still the media root.
    staticDir: mediaDir(),
    // The same picture uploaded on two days keeps one file name, in two date folders.
    filenameCompoundIndex: ['filename', 'prefix'],
    mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
    adminThumbnail: 'thumb',
    // Cropping or moving the focal point would rewrite the files under the same hashed name,
    // and /media serves them as immutable: a changed picture must come in as a new upload.
    crop: false,
    focalPoint: false,
    // Files come from the editor's own device only; the server never fetches a URL.
    pasteURL: false,
    imageSizes: [
      { name: 'slide', generateImageName: sizeFilename, width: 1200, withoutEnlargement: true, formatOptions: webp(90) },
      { name: 'thumb', generateImageName: sizeFilename, width: 600, withoutEnlargement: true, formatOptions: webp(80) },
      { name: 'card', generateImageName: sizeFilename, width: 700, withoutEnlargement: true, formatOptions: webp(80) },
    ],
  },
}
