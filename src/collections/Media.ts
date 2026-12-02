import path from 'path'
import type { CollectionConfig } from 'payload'

import { anyone, isStaff } from '@/access/roles'
import { hashedFilename } from '@/lib/hashedFilename'

const webp = (quality: number) => ({ format: 'webp' as const, options: { quality } })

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
      { name: 'slide', width: 1200, withoutEnlargement: true, formatOptions: webp(90) },
      { name: 'thumb', width: 600, withoutEnlargement: true, formatOptions: webp(80) },
      { name: 'card', width: 700, withoutEnlargement: true, formatOptions: webp(80) },
    ],
  },
}
