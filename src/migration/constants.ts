import type { Locale } from '@/lib/urls'

export const ROOT_BOOK_SLUG = 'main'

/** Display names of the books; a book that is not listed is named after its folder. */
export const BOOK_NAMES: Record<string, string> = {
  main: 'สมุดหลัก',
  coolyag: 'Cool YAG',
  picolaser: 'Pico Laser',
}

/** Filter option codes of the legacy site that are spelled differently from the app's category slugs. */
export const CATEGORY_ALIASES: Record<string, string> = {
  'filler-marionetteline': 'filler-marionette-line',
}

/** The app's category code for a filter option code or a review class of the legacy site. */
export function categoryCode(legacy: string): string {
  return Object.hasOwn(CATEGORY_ALIASES, legacy) ? CATEGORY_ALIASES[legacy] : legacy
}

/** Interface texts of a book's reviews page, in each language. */
export const DEFAULT_UI: Record<
  Locale,
  { backLabel: string; clearLabel: string; submitLabel: string; noResultText: string; searchPrefix: string }
> = {
  th: { backLabel: 'ย้อนกลับ', clearLabel: 'ล้างข้อมูล', submitLabel: 'ตกลง', noResultText: 'ไม่พบรีวิวที่ค้นหา', searchPrefix: 'ค้นหา: ' },
  en: { backLabel: 'Go Back', clearLabel: 'Clear', submitLabel: 'Submit', noResultText: 'No reviews found', searchPrefix: 'Search: ' },
  cn: { backLabel: 'Go Back', clearLabel: '清除', submitLabel: '确认', noResultText: '未找到相关案例', searchPrefix: '搜索：' },
}
