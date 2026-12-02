import { createHash } from 'crypto'

/** Inserts the first 8 hex chars of the content's SHA-256 before the extension. */
export function hashedFilename(originalName: string, data: Buffer): string {
  const hash = createHash('sha256').update(data).digest('hex').slice(0, 8)
  const dot = originalName.lastIndexOf('.')
  if (dot <= 0) return `${originalName}-${hash}`
  return `${originalName.slice(0, dot)}-${hash}${originalName.slice(dot)}`
}
