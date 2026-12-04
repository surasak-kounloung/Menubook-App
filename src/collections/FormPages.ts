import type { CollectionConfig } from 'payload'

import { staffOnly } from '@/access/roles'
import { validateHttpUrl } from '@/fields/link'
import { pageFields } from '@/fields/page'
import { pageInUseGuard } from '@/hooks/deleteGuards'
import { revalidatePublicAfterChange, revalidatePublicAfterDelete } from '@/hooks/revalidatePublic'
import { uniquePageSlug } from '@/hooks/uniquePageSlug'
import { previewPath } from '@/lib/previewPath'

export const FormPages: CollectionConfig = {
  slug: 'form-pages',
  labels: { singular: 'หน้าแบบฟอร์ม', plural: 'หน้าแบบฟอร์ม' },
  admin: { useAsTitle: 'title', group: 'เนื้อหา', preview: (doc, { locale, req }) => previewPath(req.payload, 'form-pages', doc, locale) },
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
      name: 'formActionUrl',
      type: 'text',
      required: true,
      label: 'URL ปลายทางของ Google Forms',
      validate: validateHttpUrl,
    },
    {
      name: 'fields',
      type: 'array',
      label: 'ช่องกรอก',
      fields: [
        { name: 'label', type: 'text', localized: true, label: 'ป้าย' },
        { name: 'entryName', type: 'text', label: 'ชื่อช่องของ Google (เช่น entry.657383325)' },
        {
          name: 'type',
          type: 'select',
          defaultValue: 'text',
          label: 'ชนิด',
          options: [
            { label: 'ข้อความ', value: 'text' },
            { label: 'ตัวเลือก', value: 'select' },
          ],
        },
        {
          name: 'options',
          type: 'array',
          label: 'ตัวเลือก',
          admin: { condition: (_, siblingData) => siblingData?.type === 'select' },
          fields: [{ name: 'value', type: 'text', required: true, label: 'ค่า' }],
        },
      ],
    },
    { name: 'submitLabel', type: 'text', localized: true, label: 'ข้อความปุ่มส่ง' },
    { name: 'successMessage', type: 'text', localized: true, label: 'ข้อความเมื่อสำเร็จ' },
    { name: 'errorMessage', type: 'text', localized: true, label: 'ข้อความเมื่อผิดพลาด' },
  ],
}
