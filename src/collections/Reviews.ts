import type { CollectionConfig } from 'payload'

import { staffOnly } from '@/access/roles'
import { reviewOrderEndpoint } from '@/endpoints/reviewOrder'
import { LOCALE_OPTIONS } from '@/fields/page'
import { revalidatePublicAfterDelete } from '@/hooks/revalidatePublic'
import { reviewOnTop, revalidateReviewAfterChange } from '@/hooks/reviewOrder'
import { previewPath } from '@/lib/previewPath'
import { LOCALES } from '@/lib/urls'

import { categoriesOfSameBook } from './ReviewCategories'

export const Reviews: CollectionConfig = {
  slug: 'reviews',
  labels: { singular: 'รีวิว', plural: 'รีวิว' },
  orderable: true,
  endpoints: [reviewOrderEndpoint],
  admin: {
    useAsTitle: 'alt',
    group: 'เนื้อหา',
    defaultColumns: ['cardImage', 'alt', 'categories', 'showIn'],
    preview: (doc, { locale, req }) => previewPath(req.payload, 'reviews', doc, locale),
    // Under the list's header: the button to the page that orders a whole book's reviews at once.
    components: { Description: '/components/admin/reviewOrder/ReviewOrderListButton#ReviewOrderListButton' },
  },
  access: staffOnly,
  hooks: { beforeChange: [reviewOnTop], afterChange: [revalidateReviewAfterChange], afterDelete: [revalidatePublicAfterDelete] },
  fields: [
    { name: 'book', type: 'relationship', relationTo: 'books', required: true, index: true, label: 'สมุด' },
    // One list for every language (not localized): which language pages show the review; none hides it everywhere.
    {
      name: 'showIn',
      type: 'select',
      hasMany: true,
      defaultValue: [...LOCALES],
      label: 'ภาษาที่แสดงผล',
      options: LOCALE_OPTIONS,
      admin: {
        components: {
          Field: '/components/admin/ShowInField#ShowInField',
          Cell: '/components/admin/ShowInCell#ShowInCell',
        },
      },
    },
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
