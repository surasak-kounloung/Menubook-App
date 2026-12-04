import type { CollectionConfig } from 'payload'

import { staffOnly } from '@/access/roles'
import { pageFields } from '@/fields/page'
import { pageInUseGuard } from '@/hooks/deleteGuards'
import { revalidatePublicAfterChange, revalidatePublicAfterDelete } from '@/hooks/revalidatePublic'
import { uniquePageSlug } from '@/hooks/uniquePageSlug'
import { previewPath } from '@/lib/previewPath'

export const PositionPages: CollectionConfig = {
  slug: 'position-pages',
  labels: { singular: 'หน้าตำแหน่ง', plural: 'หน้าตำแหน่ง' },
  admin: { useAsTitle: 'title', group: 'เนื้อหา', preview: (doc, { locale, req }) => previewPath(req.payload, 'position-pages', doc, locale) },
  // A copy would keep the slug, which must be unique in its book.
  disableDuplicate: true,
  access: staffOnly,
  hooks: {
    beforeValidate: [uniquePageSlug('position')],
    beforeDelete: [pageInUseGuard],
    afterChange: [revalidatePublicAfterChange],
    afterDelete: [revalidatePublicAfterDelete],
  },
  fields: [...pageFields(), { name: 'image', type: 'upload', relationTo: 'media', localized: true, label: 'รูป' }],
}
