/** Thai names of the content languages, for sentences such as "กำลังแก้ภาษาไทย". */
export const THAI_LOCALE_NAME: Record<string, string> = { th: 'ไทย', en: 'อังกฤษ', cn: 'จีน' }

/** Summary line above the slide cards: `<n> สไลด์ · ซ่อน <h> · กำลังแก้ภาษา<name>`, without the hidden part when none is hidden. */
export function slideSummary(total: number, hidden: number, localeCode: string): string {
  const parts = [`${total} สไลด์`]
  if (hidden > 0) parts.push(`ซ่อน ${hidden}`)
  parts.push(`กำลังแก้ภาษา${THAI_LOCALE_NAME[localeCode] ?? localeCode}`)
  return parts.join(' · ')
}

/**
 * The 0-based index of a slide position typed as its 1-based card number, e.g. `' 3 '` → `{ index: 2 }`.
 * Only whole numbers from 1 to `rowCount` pass; anything else gives the error text for the move dialog.
 */
export function parsePosition(input: string, rowCount: number): { index: number } | { error: string } {
  const text = input.trim()
  const position = Number(text)
  if (/^\d+$/.test(text) && position >= 1 && position <= rowCount) return { index: position - 1 }
  return { error: `ใส่ตัวเลข 1–${rowCount}` }
}

/** One REST request for every media document in `ids` (deduplicated, first-seen order), or `null` when there is none. */
export function mediaBatchUrl(ids: (number | string)[]): string | null {
  const unique = [...new Set(ids.map(String))]
  if (unique.length === 0) return null
  return `/api/media?depth=0&pagination=false&where[id][in]=${unique.map(encodeURIComponent).join(',')}`
}
