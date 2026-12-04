import type { CollectionConfig } from 'payload'

import { staffOnly } from '@/access/roles'
import { revalidatePublicAfterChange, revalidatePublicAfterDelete } from '@/hooks/revalidatePublic'
import { previewPath } from '@/lib/previewPath'

import { categoriesOfSameBook } from './ReviewCategories'

export const Reviews: CollectionConfig = {
  slug: 'reviews',
  labels: { singular: 'รีวิว', plural: 'รีวิว' },
  orderable: true,
  admin: {
    useAsTitle: 'alt',
    group: 'เนื้อหา',
    defaultColumns: ['cardImage', 'alt', 'categories', 'visible'],
    preview: (doc, { locale, req }) => previewPath(req.payload, 'reviews', doc, locale),
  },
  access: staffOnly,
  hooks: { afterChange: [revalidatePublicAfterChange], afterDelete: [revalidatePublicAfterDelete] },
  fields: [
    { name: 'book', type: 'relationship', relationTo: 'books', required: true, index: true, label: 'สมุด' },
    { name: 'visible', type: 'checkbox', defaultValue: true, label: 'แสดง' },
    { name: 'categories', type: 'relationship', relationTo: 'review-categories', hasMany: true, label: 'หมวด', filterOptions: categoriesOfSameBook },
    {
      name: 'tags',
      type: 'array',
      localized: true,
      label: 'ป้ายบนการ์ด',
      fields: [{ name: 'text', type: 'text', required: true, label: 'ข้อความ' }],
    },
    { name: 'cardImage', type: 'upload', relationTo: 'media', required: true, label: 'รูปการ์ด' },
    { name: 'popupImage', type: 'upload', relationTo: 'media', localized: true, label: 'รูป popup' },
    { name: 'alt', type: 'text', localized: true, label: 'คำอธิบายรูป (alt)' },
  ],
}
