import type { Field, FieldHook } from 'payload'

import { toId } from '@/lib/ids'
import { LOCALES, RESERVED_PAGE_SLUGS, SLUG_PATTERN } from '@/lib/urls'

/** The site's languages as select options, in their order: the labels the back office shows. */
export const LOCALE_OPTIONS = [
  { label: 'ไทย', value: 'th' },
  { label: 'English', value: 'en' },
  { label: '中文', value: 'cn' },
] satisfies Array<{ label: string; value: (typeof LOCALES)[number] }>

export const SLUG_CHANGE_WARNING = 'การเปลี่ยน slug จะเปลี่ยน URL ของหน้า ลิงก์และแท็บเล็ตที่เปิด URL เดิมอยู่จะเปิดไม่ได้'
export const SEO_GROUP_LABEL = 'ข้อมูลสำหรับ SEO (ว่างได้)'

/**
 * `<slug> (<book name>)`, written on every save so link pickers can tell apart pages of
 * different books that share a slug. It does not follow a later rename of the book.
 */
const pageTitle: FieldHook = async ({ data, originalDoc, req }) => {
  const slug: unknown = data?.slug ?? originalDoc?.slug
  const bookId = toId(data?.book ?? originalDoc?.book)
  if (typeof slug !== 'string' || bookId === undefined) return undefined
  const book = await req.payload.findByID({ collection: 'books', id: bookId, depth: 0, req, overrideAccess: true, disableErrors: true })
  return book ? `${slug} (${book.name})` : slug
}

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
      admin: { description: SLUG_CHANGE_WARNING },
      validate: (value: string | null | undefined) => {
        if (!value) return 'กรุณากรอก slug'
        if (!SLUG_PATTERN.test(value)) return 'slug ใช้ได้เฉพาะตัวพิมพ์เล็ก a-z ตัวเลข 0-9 และเครื่องหมาย - เท่านั้น'
        if ((RESERVED_PAGE_SLUGS as readonly string[]).includes(value)) return `slug "${value}" ถูกสงวนไว้ กรุณาใช้ชื่ออื่น`
        return true
      },
    },
    {
      name: 'title',
      type: 'text',
      label: 'ชื่อที่แสดงในหลังบ้าน',
      admin: { readOnly: true },
      hooks: { beforeChange: [pageTitle] },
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
      options: LOCALE_OPTIONS,
    },
    {
      name: 'meta',
      type: 'group',
      label: SEO_GROUP_LABEL,
      fields: [
        { name: 'title', type: 'text', localized: true, label: 'title ของหน้า (ว่างได้)' },
        { name: 'description', type: 'textarea', localized: true, label: 'description ของหน้า (ว่างได้)' },
      ],
    },
  ]
}
