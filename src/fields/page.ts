import type { Field } from 'payload'

import { LOCALES, RESERVED_PAGE_SLUGS, SLUG_PATTERN } from '@/lib/urls'

/** Fields shared by every page collection that lives inside a book. */
export function pageFields(): Field[] {
  return [
    { name: 'book', type: 'relationship', relationTo: 'books', required: true, index: true, label: 'สมุด' },
    {
      name: 'slug',
      type: 'text',
      required: true,
      index: true,
      label: 'slug (ส่วนของ URL)',
      validate: (value: string | null | undefined) => {
        if (!value) return 'กรุณากรอก slug'
        if (!SLUG_PATTERN.test(value)) return 'slug ใช้ได้เฉพาะตัวพิมพ์เล็ก a-z ตัวเลข 0-9 และเครื่องหมาย - เท่านั้น'
        if ((RESERVED_PAGE_SLUGS as readonly string[]).includes(value)) return `slug "${value}" ถูกสงวนไว้ กรุณาใช้ชื่ออื่น`
        return true
      },
    },
    {
      name: 'locales',
      type: 'select',
      hasMany: true,
      // A table named `<collection>_locales` is Payload's localization table; the table and enum names must also differ.
      dbName: ({ tableName }) => `${tableName}_enabled_locales`,
      enumName: ({ tableName }) => `enum_${tableName}_enabled_locales`,
      required: true,
      defaultValue: [...LOCALES],
      label: 'ภาษาที่เปิดใช้',
      options: [
        { label: 'ไทย', value: 'th' },
        { label: 'English', value: 'en' },
        { label: '中文', value: 'cn' },
      ],
    },
    {
      name: 'meta',
      type: 'group',
      fields: [
        { name: 'title', type: 'text', localized: true, label: 'title ของหน้า (ว่างได้)' },
        { name: 'description', type: 'textarea', localized: true, label: 'description ของหน้า (ว่างได้)' },
      ],
    },
  ]
}
