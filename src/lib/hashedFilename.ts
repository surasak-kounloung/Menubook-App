import { createHash } from 'crypto'

/**
 * Inserts the first 8 hex chars of the content's SHA-256 before the extension.
 * Leading dots are stripped from the base name so a stored file is never a dot-file; "file" is used if nothing is left.
 */
export function hashedFilename(originalName: string, data: Buffer): string {
  const hash = createHash('sha256').update(data).digest('hex').slice(0, 8)
  const dot = originalName.lastIndexOf('.')
  const rawBase = dot < 0 ? originalName : originalName.slice(0, dot)
  const extension = dot < 0 ? '' : originalName.slice(dot)
  const base = rawBase.replace(/^\.+/, '') || 'file'
  return `${base}-${hash}${extension}`
}
