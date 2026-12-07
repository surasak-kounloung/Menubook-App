/** Thai names of the content languages, for sentences such as "กำลังแก้ภาษาไทย". */
export const THAI_LOCALE_NAME: Record<string, string> = { th: 'ไทย', en: 'อังกฤษ', cn: 'จีน' }

/** Summary line above the slide cards: `<n> สไลด์ · ซ่อน <h> · กำลังแก้ภาษา<name>`, without the hidden part when none is hidden. */
export function slideSummary(total: number, hidden: number, localeCode: string): string {
  const parts = [`${total} สไลด์`]
  if (hidden > 0) parts.push(`ซ่อน ${hidden}`)
  parts.push(`กำลังแก้ภาษา${THAI_LOCALE_NAME[localeCode] ?? localeCode}`)
  return parts.join(' · ')
}

/** One REST request for every media document in `ids` (deduplicated, first-seen order), or `null` when there is none. */
export function mediaBatchUrl(ids: (number | string)[]): string | null {
  const unique = [...new Set(ids.map(String))]
  if (unique.length === 0) return null
  return `/api/media?depth=0&pagination=false&where[id][in]=${unique.map(encodeURIComponent).join(',')}`
}
