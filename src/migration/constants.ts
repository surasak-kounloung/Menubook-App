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

export { DEFAULT_UI } from '@/lib/uiDefaults'
