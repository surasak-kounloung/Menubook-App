import * as qs from 'qs-esm'

/** Query string (starting with `?`) for the current page in another locale; every other parameter is kept. */
export function localeHref(search: string, code: string): string {
  return qs.stringify({ ...qs.parse(search, { depth: 10, ignoreQueryPrefix: true }), locale: code }, { addQueryPrefix: true })
}
