export type Id = number | string

/** The id of a relationship value, whether it arrives as a bare id or as a populated document. */
export const toId = (value: unknown): Id | undefined => {
  if (value && typeof value === 'object' && 'id' in value) return (value as { id: Id }).id
  return (value as Id | null | undefined) ?? undefined
}
