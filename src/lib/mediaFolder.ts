import path from 'path'

const DATE_FOLDER = /^\d{4}\/(0[1-9]|1[0-2])\/(0[1-9]|[12]\d|3[01])$/

/** Upload date folder `YYYY/MM/DD` in Thai time (Asia/Bangkok), whatever the machine time zone. */
export function dateFolder(now: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now)
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
  return `${get('year')}/${get('month')}/${get('day')}`
}

/** True only for a valid `YYYY/MM/DD` folder (month 01-12, day 01-31). */
export function isDateFolder(value: string): boolean {
  return DATE_FOLDER.test(value)
}

/**
 * Absolute path `<root>/<prefix>/<filename>` (or `<root>/<filename>` for an empty prefix),
 * or null when the prefix or name is unsafe or the result would fall outside `root`.
 */
export function mediaFilePath(root: string, prefix: string | null | undefined, filename: string): string | null {
  if (prefix && !isDateFolder(prefix)) return null
  if (!filename || filename.startsWith('.') || /[/\\\0]/.test(filename)) return null
  const resolvedRoot = path.resolve(root)
  const full = path.resolve(resolvedRoot, prefix || '', filename)
  return full.startsWith(resolvedRoot + path.sep) ? full : null
}
