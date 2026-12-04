import type { Locale } from '@/lib/urls'

/** Interface texts of a book's reviews page, in each language. */
export const DEFAULT_UI: Record<
  Locale,
  { backLabel: string; clearLabel: string; submitLabel: string; noResultText: string; searchPrefix: string }
> = {
  th: { backLabel: 'ย้อนกลับ', clearLabel: 'ล้างข้อมูล', submitLabel: 'ตกลง', noResultText: 'ไม่พบรีวิวที่ค้นหา', searchPrefix: 'ค้นหา: ' },
  en: { backLabel: 'Go Back', clearLabel: 'Clear', submitLabel: 'Submit', noResultText: 'No reviews found', searchPrefix: 'Search: ' },
  cn: { backLabel: 'Go Back', clearLabel: '清除', submitLabel: '确认', noResultText: '未找到相关案例', searchPrefix: '搜索：' },
}
