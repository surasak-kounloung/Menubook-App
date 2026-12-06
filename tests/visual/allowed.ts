/**
 * Differences that are accepted on purpose: a page (and optionally one width or one interactive state) may differ
 * from the legacy site up to `maxRatio`. Every entry names its reason. Task 9 fills this in.
 */
export type AllowedDifference = { urlPath: string; width?: number; state?: string; maxRatio: number; reason: string }

export const ALLOWED: AllowedDifference[] = []

/** The largest ratio the pair may reach: the matching entry's `maxRatio`, or `fallback`. */
export function allowedRatio(urlPath: string, width: number, state: string | undefined, fallback: number): number {
  const entry = ALLOWED.find(
    (item) => item.urlPath === urlPath && (item.width === undefined || item.width === width) && item.state === state,
  )
  return entry ? entry.maxRatio : fallback
}
