import type { CollectionSlug, Field } from 'payload'

/** Collections a link can point to. Later tasks add the page collections here. */
export const PAGE_COLLECTIONS: CollectionSlug[] = ['books', 'slide-pages', 'review-pages', 'position-pages', 'form-pages']

type LinkFieldOptions = { name?: string; label?: string; required?: boolean }

/** Internal page or external URL. A link to `books` means that book's home page. */
export function linkField({ name = 'link', label = 'ปลายทาง', required = false }: LinkFieldOptions = {}): Field {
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
        required,
        admin: { condition: (_, siblingData) => siblingData?.type !== 'external' },
      },
      {
        name: 'url',
        type: 'text',
        label: 'URL',
        required,
        admin: { condition: (_, siblingData) => siblingData?.type === 'external' },
      },
      { name: 'newTab', type: 'checkbox', label: 'เปิดแท็บใหม่', defaultValue: false },
    ],
  }
}
