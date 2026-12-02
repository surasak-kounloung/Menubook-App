import { ValidationError, type CollectionBeforeValidateHook, type CollectionConfig } from 'payload'

import { isStaff } from '@/access/roles'
import { categoryInUseGuard } from '@/hooks/deleteGuards'
import { toId } from '@/lib/ids'
import { SLUG_PATTERN } from '@/lib/urls'

/** A category code identifies the category inside its book, so it may not repeat there. */
const uniqueCodeInBook: CollectionBeforeValidateHook = async ({ data, originalDoc, req, operation }) => {
  const code: string | undefined = data?.code ?? originalDoc?.code
  const bookId = toId(data?.book ?? originalDoc?.book)
  if (!code || bookId === undefined) return data
  const selfId = operation === 'update' ? originalDoc?.id : undefined
  const { totalDocs } = await req.payload.count({
    collection: 'review-categories',
    req,
    overrideAccess: true,
    where: {
      book: { equals: bookId },
      code: { equals: code },
      ...(selfId !== undefined ? { id: { not_equals: selfId } } : {}),
    },
  })
  if (totalDocs > 0) {
    throw new ValidationError({ errors: [{ path: 'code', message: `รหัสหมวด "${code}" ถูกใช้แล้วในสมุดนี้ กรุณาใช้รหัสอื่น` }] })
  }
  return data
}

export const ReviewCategories: CollectionConfig = {
  slug: 'review-categories',
  labels: { singular: 'หมวดรีวิว', plural: 'หมวดรีวิว' },
  admin: { useAsTitle: 'label', group: 'เนื้อหา' },
  access: { read: isStaff, create: isStaff, update: isStaff, delete: isStaff },
  hooks: { beforeValidate: [uniqueCodeInBook], beforeDelete: [categoryInUseGuard] },
  fields: [
    { name: 'book', type: 'relationship', relationTo: 'books', required: true, index: true, label: 'สมุด' },
    {
      name: 'code',
      type: 'text',
      required: true,
      index: true,
      label: 'รหัสหมวด (ตัวอังกฤษ เช่น filler-undereye)',
      validate: (value: string | null | undefined) => {
        if (!value) return 'กรุณากรอกรหัสหมวด'
        if (!SLUG_PATTERN.test(value)) return 'รหัสหมวดใช้ได้เฉพาะตัวพิมพ์เล็ก a-z ตัวเลข 0-9 และเครื่องหมาย - เท่านั้น'
        return true
      },
    },
    { name: 'label', type: 'text', required: true, localized: true, label: 'ชื่อหมวด' },
  ],
}
