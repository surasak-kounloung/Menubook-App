import type { CollectionConfig } from 'payload'

import { staffOnly } from '@/access/roles'
import { pageFields } from '@/fields/page'
import { pageInUseGuard } from '@/hooks/deleteGuards'
import { revalidatePublicAfterChange, revalidatePublicAfterDelete } from '@/hooks/revalidatePublic'
import { uniquePageSlug } from '@/hooks/uniquePageSlug'
import { previewPath } from '@/lib/previewPath'

import { categoriesOfSameBook } from './ReviewCategories'

export const ReviewPages: CollectionConfig = {
  slug: 'review-pages',
  labels: { singular: 'หน้ารีวิว', plural: 'หน้ารีวิว' },
  admin: { useAsTitle: 'title', group: 'เนื้อหา', preview: (doc, { locale, req }) => previewPath(req.payload, 'review-pages', doc, locale) },
  // A copy would keep the slug, which must be unique in its book.
  disableDuplicate: true,
  access: staffOnly,
  hooks: {
    beforeValidate: [uniquePageSlug('top-level')],
    beforeDelete: [pageInUseGuard],
    afterChange: [revalidatePublicAfterChange],
    afterDelete: [revalidatePublicAfterDelete],
  },
  fields: [
    ...pageFields(),
    { name: 'heading', type: 'text', localized: true, label: 'หัวข้อ' },
    {
      name: 'filterGroups',
      type: 'array',
      label: 'กลุ่มตัวกรอง',
      fields: [
        { name: 'label', type: 'text', localized: true, label: 'ชื่อกลุ่ม' },
        { name: 'twoColumn', type: 'checkbox', defaultValue: false, label: 'แสดงสองคอลัมน์' },
        {
          name: 'categories',
          type: 'relationship',
          relationTo: 'review-categories',
          hasMany: true,
          label: 'หมวดในกลุ่ม',
          filterOptions: categoriesOfSameBook,
        },
      ],
    },
  ],
}
