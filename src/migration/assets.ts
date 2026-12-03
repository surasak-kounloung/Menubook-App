import fs from 'node:fs'
import path from 'node:path'

export const WP_UPLOADS_PREFIX = /^https?:\/\/[^/]+\/wp-content\/uploads\//

/** `https:`, `data:`, `//host/x` and the like. */
const URL_LIKE = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i

const BACKSLASH_REASON = 'ที่อยู่รูปมีเครื่องหมาย \\ ซึ่งเว็บไม่ใช้เป็นตัวคั่นโฟลเดอร์ จึงไม่อ่านไฟล์นี้'

/**
 * A local reference becomes a POSIX path from the legacy root (query and fragment dropped); a URL is returned as it is.
 * A path that climbs above the root keeps its leading `..` so that `resolveAsset` can refuse it.
 */
export function canonicalRef(ref: string, htmlRelFile: string): string {
  const value = ref.trim()
  if (value === '' || URL_LIKE.test(value)) return value
  const local = value.split(/[?#]/)[0]
  if (local.startsWith('/')) return path.posix.normalize(local.replace(/^\/+/, ''))
  return path.posix.normalize(path.posix.join(path.posix.dirname(htmlRelFile), local))
}

export type ResolvedAsset =
  | { kind: 'file'; source: 'legacy' | 'wp'; absPath: string; listPath: string; exists: boolean }
  | { kind: 'unsupported'; reason: string }

/**
 * `ref` must already have gone through `canonicalRef`. `listPath` is relative to the root of its source.
 * A path with `\` is refused: the root check reads `/` only, and Windows would take `\` as a folder separator.
 */
export function resolveAsset(ref: string, roots: { legacyRoot: string; wpUploadsRoot: string | null }): ResolvedAsset {
  if (WP_UPLOADS_PREFIX.test(ref)) {
    let decoded: string
    try {
      decoded = decodeURIComponent(ref.replace(WP_UPLOADS_PREFIX, '').split(/[?#]/)[0])
    } catch {
      return { kind: 'unsupported', reason: `ที่อยู่รูปเข้ารหัสด้วย % ไม่ถูกต้อง: ${ref}` }
    }
    if (decoded.includes('\\')) return { kind: 'unsupported', reason: `${BACKSLASH_REASON}: ${ref}` }
    const listPath = path.posix.normalize(decoded)
    if (escapesRoot(listPath)) return { kind: 'unsupported', reason: `ที่อยู่รูปชี้ออกนอกโฟลเดอร์ uploads ของ WordPress: ${ref}` }
    if (roots.wpUploadsRoot === null) return { kind: 'file', source: 'wp', absPath: '', listPath, exists: false }
    const absPath = path.join(roots.wpUploadsRoot, ...listPath.split('/'))
    return { kind: 'file', source: 'wp', absPath, listPath, exists: isFile(absPath) }
  }
  if (URL_LIKE.test(ref)) return { kind: 'unsupported', reason: `ไม่ใช่ไฟล์ของเว็บเดิม และไม่ใช่รูปใน uploads ของ WordPress: ${ref}` }
  if (ref === '') return { kind: 'unsupported', reason: 'ไม่ได้ระบุที่อยู่รูป' }
  if (ref.includes('\\')) return { kind: 'unsupported', reason: `${BACKSLASH_REASON}: ${ref}` }
  const listPath = path.posix.normalize(ref)
  if (escapesRoot(listPath)) return { kind: 'unsupported', reason: `ที่อยู่รูปชี้ออกนอกโฟลเดอร์เว็บเดิม: ${ref}` }
  const absPath = path.join(roots.legacyRoot, ...listPath.split('/'))
  return { kind: 'file', source: 'legacy', absPath, listPath, exists: isFile(absPath) }
}

function escapesRoot(posixPath: string): boolean {
  return posixPath === '..' || posixPath.startsWith('../') || posixPath.startsWith('/')
}

function isFile(absPath: string): boolean {
  try {
    return fs.statSync(absPath).isFile()
  } catch {
    return false
  }
}
