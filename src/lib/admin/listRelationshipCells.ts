import type { CollectionConfig, Field } from 'payload'

/**
 * The list cell of every relationship and upload column. Payload's own cell asks for the documents only after an
 * IntersectionObserver reports the row on screen, and it reads the first report of a batch. On a busy page or after a
 * fast scroll, a row's last report can still say "below the screen", and the row then shows "<ไม่มี …>" until the page
 * is reloaded. This cell asks as soon as the row is there (a list page has at most 100 rows, and Payload's provider
 * fetches them in one request per collection).
 */
export const LIST_RELATIONSHIP_CELL = '/components/admin/ListRelationshipCell#ListRelationshipCell'

/** Payload's list cells show the first three related documents, then "and N more". */
export const SHOWN_RELATIONSHIPS = 3

export type ListRelationship = { relationTo: string; value: number | string }

/** What Payload's list provider knows of each document: loaded, `null` while loading, `false` when not found. */
export type KnownDocuments = Record<string, Record<number | string, false | null | { id: number | string }>>

const isId = (value: unknown): value is number | string => typeof value === 'number' || (typeof value === 'string' && value !== '')

/** The documents a cell shows, from the stored value: an id, ids, `{ relationTo, value }` pairs, or populated documents. */
export function shownValues(cellData: unknown, relationTo: unknown): ListRelationship[] {
  const items = Array.isArray(cellData) ? cellData : cellData === null || cellData === undefined || cellData === '' ? [] : [cellData]
  return items.slice(0, SHOWN_RELATIONSHIPS).flatMap((item): ListRelationship[] => {
    if (item && typeof item === 'object' && 'relationTo' in item && 'value' in item && typeof item.relationTo === 'string') {
      const value = item.value && typeof item.value === 'object' && 'id' in item.value ? item.value.id : item.value
      return isId(value) ? [{ relationTo: item.relationTo, value }] : []
    }
    if (typeof relationTo !== 'string') return []
    if (isId(item)) return [{ relationTo, value: item }]
    if (item && typeof item === 'object' && 'id' in item && isId(item.id)) return [{ relationTo, value: item.id }]
    return []
  })
}

/** The documents to ask for: only those the list has not asked for yet (asking again would reload a loaded one). */
export function relationshipsToRequest(values: ListRelationship[], documents: KnownDocuments): ListRelationship[] {
  return values.filter(({ relationTo, value }) => documents[relationTo]?.[value] === undefined)
}

function withCell(fields: Field[]): Field[] {
  return fields.map((field): Field => {
    switch (field.type) {
      case 'relationship':
      case 'upload':
        if (field.admin?.components?.Cell) return field
        return { ...field, admin: { ...field.admin, components: { ...field.admin?.components, Cell: LIST_RELATIONSHIP_CELL } } } as Field
      // Their fields become list columns of their own; an array's or blocks' fields never do.
      case 'group':
      case 'row':
      case 'collapsible':
        return { ...field, fields: withCell(field.fields) } as Field
      case 'tabs':
        return { ...field, tabs: field.tabs.map((tab) => ({ ...tab, fields: withCell(tab.fields) })) }
      default:
        return field
    }
  })
}

/** The collections with {@link LIST_RELATIONSHIP_CELL} on every relationship and upload field that has no cell of its own. */
export function withListRelationshipCells(collections: CollectionConfig[]): CollectionConfig[] {
  return collections.map((collection) => ({ ...collection, fields: withCell(collection.fields) }))
}
