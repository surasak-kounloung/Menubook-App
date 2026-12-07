import type { CollectionConfig, NumberField } from 'payload'

import { isStaff, staffOnly } from '@/access/roles'
import { linkField } from '@/fields/link'
import { pageFields } from '@/fields/page'
import { pageInUseGuard } from '@/hooks/deleteGuards'
import { revalidatePublicAfterChange, revalidatePublicAfterDelete } from '@/hooks/revalidatePublic'
import { uniquePageSlug } from '@/hooks/uniquePageSlug'
import { previewPath } from '@/lib/previewPath'

const box = (name: string, label: string): NumberField => ({
  name,
  type: 'number',
  required: true,
  min: 0,
  label,
  admin: { description: 'วัดบนรูปกว้าง 1200px' },
})

export const SlidePages: CollectionConfig = {
  slug: 'slide-pages',
  labels: { singular: 'หน้าสไลด์', plural: 'หน้าสไลด์' },
  admin: {
    useAsTitle: 'title',
    // The list's columns as before the slides moved first (Payload otherwise takes the first fields).
    defaultColumns: ['title', 'book', 'slug', 'locales'],
    group: 'เนื้อหา',
    preview: (doc, { locale, req }) => previewPath(req.payload, 'slide-pages', doc, locale),
  },
  // A copy would keep the slug, which must be unique in its book.
  disableDuplicate: true,
  versions: { maxPerDoc: 20 },
  access: { ...staffOnly, readVersions: isStaff },
  hooks: {
    beforeValidate: [uniquePageSlug('top-level')],
    beforeDelete: [pageInUseGuard],
    afterChange: [revalidatePublicAfterChange],
    afterDelete: [revalidatePublicAfterDelete],
  },
  fields: [
    // First, so the cards are the first thing on the page (the approved mockup); the page fields follow.
    {
      name: 'slides',
      type: 'array',
      localized: true,
      label: 'สไลด์',
      // The list view's add button reads "เพิ่ม สไลด์" (Payload takes the singular label, else the field name).
      labels: { singular: 'สไลด์', plural: 'สไลด์' },
      admin: {
        initCollapsed: true,
        components: {
          // Cards by default; its list view is Payload's own array field, which shows this row label.
          Field: '/components/admin/slides/SlideCardsField#SlideCardsField',
          RowLabel: '/components/admin/SlideRowLabel#SlideRowLabel',
        },
      },
      fields: [
        { name: 'image', type: 'upload', relationTo: 'media', label: 'รูป' },
        { name: 'visible', type: 'checkbox', defaultValue: true, label: 'แสดง' },
        {
          name: 'hotspots',
          type: 'array',
          label: 'ลิงก์บนรูป',
          fields: [linkField(), box('x', 'ซ้าย (px)'), box('y', 'บน (px)'), box('width', 'กว้าง (px)'), box('height', 'สูง (px)')],
        },
      ],
    },
    ...pageFields(),
  ],
}
