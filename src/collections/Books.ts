import { ValidationError, type CollectionConfig } from 'payload'

import { isAdminField, isStaff, staffOnly } from '@/access/roles'
import { linkField } from '@/fields/link'
import { SEO_GROUP_LABEL, SLUG_CHANGE_WARNING } from '@/fields/page'
import { bookInUseGuard } from '@/hooks/deleteGuards'
import { revalidatePublicAfterChange, revalidatePublicAfterDelete } from '@/hooks/revalidatePublic'
import { bookSlugNotRootPage } from '@/hooks/uniquePageSlug'
import { previewPath } from '@/lib/previewPath'
import { RESERVED_BOOK_SLUGS, SLUG_PATTERN } from '@/lib/urls'

export const Books: CollectionConfig = {
  slug: 'books',
  labels: { singular: 'สมุดเมนู', plural: 'สมุดเมนู' },
  admin: { useAsTitle: 'name', group: 'เนื้อหา', preview: (doc, { locale, req }) => previewPath(req.payload, 'books', doc, locale) },
  // A copy would keep the slug, which must be unique.
  disableDuplicate: true,
  versions: { maxPerDoc: 20 },
  access: { ...staffOnly, readVersions: isStaff },
  hooks: {
    beforeValidate: [bookSlugNotRootPage],
    beforeDelete: [bookInUseGuard],
    afterChange: [revalidatePublicAfterChange],
    afterDelete: [revalidatePublicAfterDelete],
  },
  fields: [
    { name: 'name', type: 'text', required: true, label: 'ชื่อสมุด' },
    {
      name: 'slug',
      type: 'text',
      required: true,
      unique: true,
      index: true,
      label: 'slug (ส่วนของ URL)',
      admin: { description: SLUG_CHANGE_WARNING },
      validate: (value: string | null | undefined) => {
        if (!value) return 'กรุณากรอก slug'
        if (!SLUG_PATTERN.test(value)) return 'slug ใช้ได้เฉพาะตัวพิมพ์เล็ก a-z ตัวเลข 0-9 และเครื่องหมาย - เท่านั้น'
        if ((RESERVED_BOOK_SLUGS as readonly string[]).includes(value)) return `slug "${value}" ถูกสงวนไว้ กรุณาใช้ชื่ออื่น`
        return true
      },
    },
    {
      name: 'isRoot',
      type: 'checkbox',
      defaultValue: false,
      label: 'เป็นสมุดหลัก (ไม่มี prefix ใน URL)',
      admin: { description: 'ต้องมีสมุดหลักหนึ่งเล่มเสมอ ถ้าไม่มี หน้าเว็บทุกหน้าจะเปิดไม่ได้ เฉพาะผู้ดูแลระบบแก้ช่องนี้ได้' },
      access: { create: isAdminField, update: isAdminField },
      hooks: {
        beforeValidate: [
          async ({ value, originalDoc, req }) => {
            if (value !== true) return value
            const { totalDocs } = await req.payload.count({
              collection: 'books',
              req,
              overrideAccess: true,
              where: {
                isRoot: { equals: true },
                ...(originalDoc?.id ? { id: { not_equals: originalDoc.id } } : {}),
              },
            })
            if (totalDocs > 0) {
              throw new ValidationError(
                { errors: [{ path: 'isRoot', message: 'มีสมุดหลักอยู่แล้ว ตั้งเป็นสมุดหลักได้เพียงเล่มเดียว' }] },
                req.t,
              )
            }
            return value
          },
        ],
      },
    },
    {
      name: 'homeLayout',
      type: 'select',
      required: true,
      label: 'แบบหน้าแรก',
      options: [
        { label: 'แบบสมุดหลัก (แบนเนอร์และปุ่มรูป)', value: 'main' },
        { label: 'แบบ Cool YAG (รูปพื้นหลังและปุ่มรูป)', value: 'coolyag' },
        { label: 'แบบ Pico Laser (รูปพื้นหลังและปุ่มที่มีข้อความ)', value: 'picolaser' },
      ],
    },
    {
      name: 'nav',
      type: 'array',
      localized: true,
      label: 'เมนูนำทาง',
      fields: [{ name: 'label', type: 'text', label: 'ข้อความ' }, linkField()],
    },
    {
      name: 'home',
      type: 'group',
      label: 'หน้าแรก',
      fields: [
        {
          name: 'banners',
          type: 'array',
          localized: true,
          label: 'แบนเนอร์',
          admin: { condition: (data) => data?.homeLayout === 'main' },
          fields: [{ name: 'image', type: 'upload', relationTo: 'media', label: 'รูป' }],
        },
        { name: 'background', type: 'upload', relationTo: 'media', localized: true, label: 'รูปพื้นหลัง' },
        {
          name: 'menuButtons',
          type: 'array',
          localized: true,
          label: 'ปุ่มเมนู',
          fields: [
            { name: 'image', type: 'upload', relationTo: 'media', label: 'รูป' },
            {
              name: 'label',
              type: 'text',
              label: 'ข้อความ',
              admin: { condition: (data) => data?.homeLayout === 'picolaser' },
            },
            {
              name: 'labelAccent',
              type: 'text',
              label: 'ข้อความส่วนที่สอง',
              admin: { condition: (data) => data?.homeLayout === 'picolaser' },
            },
            linkField(),
          ],
        },
      ],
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
  ],
}
