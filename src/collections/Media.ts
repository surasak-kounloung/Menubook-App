import path from 'path'
import type { CollectionConfig } from 'payload'

import { anyone, isStaff } from '@/access/roles'
import { mediaInUseGuard } from '@/hooks/deleteGuards'
import { hashedFilename } from '@/lib/hashedFilename'

const webp = (quality: number) => ({ format: 'webp' as const, options: { quality } })

// One file per size: <stored original base name>-<size name>.<extension>
const sizeFilename = ({ originalName, sizeName, extension }: { originalName: string; sizeName: string; extension: string }) =>
  `${originalName}-${sizeName}.${extension}`

export const Media: CollectionConfig = {
  slug: 'media',
  labels: { singular: 'รูปภาพ', plural: 'รูปภาพ' },
  admin: { group: 'คลังรูป' },
  access: {
    read: anyone,
    create: isStaff,
    update: isStaff,
    delete: isStaff,
  },
  hooks: {
    beforeDelete: [mediaInUseGuard],
    beforeOperation: [
      ({ operation, req }) => {
        if ((operation === 'create' || operation === 'update') && req.file) {
          req.file.name = hashedFilename(req.file.name, req.file.data)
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
    staticDir: process.env.MEDIA_DIR ? path.resolve(process.env.MEDIA_DIR) : path.resolve(process.cwd(), 'media'),
    mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
    adminThumbnail: 'thumb',
    imageSizes: [
      { name: 'slide', generateImageName: sizeFilename, width: 1200, withoutEnlargement: true, formatOptions: webp(90) },
      { name: 'thumb', generateImageName: sizeFilename, width: 600, withoutEnlargement: true, formatOptions: webp(80) },
      { name: 'card', generateImageName: sizeFilename, width: 700, withoutEnlargement: true, formatOptions: webp(80) },
    ],
  },
}
