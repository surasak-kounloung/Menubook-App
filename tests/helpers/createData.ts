/**
 * Types data for `payload.create` when a test deliberately leaves out a field that has a
 * defaultValue (the generated types still mark it as required). Types only; no runtime effect.
 */
export function omitsDefaults<T extends object>(data: Partial<T>): T {
  return data as T
}
