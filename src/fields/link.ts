import { validations, type CollectionSlug, type Field, type RelationshipFieldSingleValidation, type TextFieldSingleValidation } from 'payload'

import { isHttpUrl } from '@/lib/urls'

/** Collections a link can point to. A link to `books` means that book's home page. */
export const PAGE_COLLECTIONS: CollectionSlug[] = ['books', 'slide-pages', 'review-pages', 'position-pages', 'form-pages']

/** For any URL an editor types that the public page will use: only http(s), never `javascript:` and the like. */
export const validateHttpUrl: TextFieldSingleValidation = (value, options) =>
  isHttpUrl(value) ? validations.text(value, options) : 'URL ต้องขึ้นต้นด้วย http:// หรือ https://'

// Payload validates `page` only for an internal link and `url` only for an external one (their admin conditions).
const validatePage: RelationshipFieldSingleValidation = (value, options) =>
  value ? validations.relationship(value, options) : 'ลิงก์ภายในต้องเลือกหน้าปลายทาง'

type LinkFieldOptions = { name?: string; label?: string }

/** Internal page or external URL. A link to `books` means that book's home page. */
export function linkField({ name = 'link', label = 'ปลายทาง' }: LinkFieldOptions = {}): Field {
  return {
    name,
    type: 'group',
    label,
    fields: [
      {
        name: 'type',
        type: 'radio',
        label: 'ชนิดลิงก์',
        defaultValue: 'internal',
        options: [
          { label: 'หน้าภายใน', value: 'internal' },
          { label: 'URL ภายนอก', value: 'external' },
        ],
      },
      {
        name: 'page',
        type: 'relationship',
        label: 'หน้า',
        relationTo: PAGE_COLLECTIONS,
        validate: validatePage,
        admin: { condition: (_, siblingData) => siblingData?.type !== 'external' },
      },
      {
        name: 'url',
        type: 'text',
        label: 'URL',
        validate: validateHttpUrl,
        admin: { condition: (_, siblingData) => siblingData?.type === 'external' },
      },
      { name: 'newTab', type: 'checkbox', label: 'เปิดแท็บใหม่', defaultValue: false },
    ],
  }
}
