import type { FlattenedField } from 'payload'

type Data = Record<string, unknown>

/**
 * Data that puts `leaf` at `path` (field names). Every array on the way gets one row;
 * `rowExtras[arrayName]` supplies that row's required fields.
 */
export function dataAt(fields: FlattenedField[], path: string[], leaf: unknown, rowExtras: Record<string, Data> = {}): Data {
  const [name, ...rest] = path
  const field = fields.find((candidate) => candidate.name === name)
  if (!field) throw new Error(`No field "${name}" in the config`)
  const value = rest.length === 0 ? leaf : dataAt('flattenedFields' in field ? field.flattenedFields : [], rest, leaf, rowExtras)
  return { [name]: field.type === 'array' ? [{ ...rowExtras[name], ...(value as Data) }] : value }
}

export type VisitedField = {
  field: FlattenedField
  /** Field names from the top of the document. */
  path: string[]
  /** The first segment of `path` that is stored once per language, if any. */
  localized?: string
}

/** Calls `visit` for every field, including fields inside groups, arrays, tabs and blocks. */
export function walkFields(fields: FlattenedField[], visit: (visited: VisitedField) => void, parent: string[] = [], localized?: string): void {
  for (const field of fields) {
    const path = [...parent, field.name]
    const perLanguage = localized ?? ('localized' in field && field.localized ? field.name : undefined)
    visit({ field, path, localized: perLanguage })
    if ('flattenedFields' in field) walkFields(field.flattenedFields, visit, path, perLanguage)
    if (field.type === 'blocks') for (const block of field.blocks) walkFields(block.flattenedFields, visit, path, perLanguage)
  }
}
