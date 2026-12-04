import type { GlobalConfig } from 'payload'

import { isAdmin, isStaff } from '@/access/roles'
import { revalidatePublicAfterGlobalChange } from '@/hooks/revalidatePublic'
import { previewPath } from '@/lib/previewPath'

export const SiteSettings: GlobalConfig = {
  slug: 'site-settings',
  label: 'ตั้งค่าเว็บไซต์',
  admin: {
    group: 'ระบบ',
    hidden: ({ user }) => user?.role !== 'admin',
    preview: (doc, { locale, req }) => previewPath(req.payload, 'site-settings', doc, locale),
  },
  access: { read: isStaff, update: isAdmin },
  hooks: { afterChange: [revalidatePublicAfterGlobalChange] },
  fields: [
    { name: 'logo', type: 'upload', relationTo: 'media', label: 'โลโก้' },
    { name: 'favicon', type: 'upload', relationTo: 'media', label: 'favicon' },
    { name: 'ogImage', type: 'upload', relationTo: 'media', label: 'รูปสำหรับแชร์ (og)' },
    {
      name: 'siteUrl',
      type: 'text',
      required: true,
      defaultValue: 'https://menubook.example.com',
      label: 'URL หลักของเว็บ',
    },
    { name: 'metaTitle', type: 'text', localized: true, label: 'title เริ่มต้น' },
    { name: 'metaDescription', type: 'textarea', localized: true, label: 'description เริ่มต้น' },
    {
      name: 'ui',
      type: 'group',
      label: 'ข้อความ UI',
      fields: [
        { name: 'backLabel', type: 'text', localized: true, label: 'ปุ่มย้อนกลับ' },
        { name: 'clearLabel', type: 'text', localized: true, label: 'ปุ่มล้างข้อมูล' },
        { name: 'submitLabel', type: 'text', localized: true, label: 'ปุ่มตกลง' },
        { name: 'noResultText', type: 'text', localized: true, label: 'ข้อความไม่พบรีวิว' },
        { name: 'searchPrefix', type: 'text', localized: true, label: 'คำนำหน้าผลค้นหา' },
      ],
    },
  ],
}
