import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { FileUploadError, ValidationError, type Payload } from 'payload'

import { hashedFilename } from '@/lib/hashedFilename'
import { resolveAsset } from '@/migration/assets'
import { payloadFieldErrors } from './errors'

const MIME_BY_EXTENSION: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
}
/** For the person reading the report: `jpg, jpeg, png, webp`. */
const ACCEPTED_TYPES = Object.keys(MIME_BY_EXTENSION)
  .map((extension) => extension.slice(1))
  .join(', ')

/** Puts legacy image files into the media library, once per reference and once per identical file. */
export class MediaImporter {
  private createdCount = 0
  private reusedCount = 0
  readonly unsupported: Array<{ ref: string; reason: string }> = []
  private readonly missingLegacy = new Set<string>()
  private readonly missingWp = new Set<string>()
  private readonly cache = new Map<string, number | string | null>()
  /** Why `get` gave null for a reference, for the list of skipped entries. */
  private readonly failures = new Map<string, string>()

  constructor(
    private readonly payload: Payload,
    private readonly roots: { legacyRoot: string; wpUploadsRoot: string | null },
  ) {}

  get created(): number {
    return this.createdCount
  }

  get reused(): number {
    return this.reusedCount
  }

  get missingLegacyFiles(): string[] {
    return [...this.missingLegacy].sort()
  }

  get missingWpFiles(): string[] {
    return [...this.missingWp].sort()
  }

  async get(ref: string): Promise<number | string | null> {
    const cached = this.cache.get(ref)
    if (cached !== undefined) return cached
    const id = await this.importRef(ref)
    this.cache.set(ref, id)
    return id
  }

  /** After `get(ref)` gave null: in Thai, whether the file was not found, or why it cannot be used (what the media library said). */
  failureOf(ref: string): string {
    return this.failures.get(ref) ?? `ไม่ได้นำเข้ารูป ${ref}`
  }

  private async importRef(ref: string): Promise<number | string | null> {
    const asset = resolveAsset(ref, this.roots)
    if (asset.kind === 'unsupported') return this.reject(ref, asset.reason)
    if (!asset.exists) {
      ;(asset.source === 'legacy' ? this.missingLegacy : this.missingWp).add(asset.listPath)
      const place =
        asset.source === 'legacy' ? 'ในโฟลเดอร์เว็บเดิม' : this.roots.wpUploadsRoot === null ? ' (ไม่ได้ระบุ --wp-uploads)' : 'ในสำเนา WordPress uploads'
      this.failures.set(ref, `หาไฟล์รูป ${ref} ไม่เจอ${place}`)
      return null
    }

    const name = path.basename(asset.absPath)
    const mimetype = MIME_BY_EXTENSION[path.extname(name).toLowerCase()]
    if (!mimetype) return this.reject(ref, `คลังรูปไม่รับไฟล์ชนิดนี้ (รับเฉพาะ ${ACCEPTED_TYPES}): ${name}`)

    const data = await readFile(asset.absPath)
    const existing = await this.payload.find({
      collection: 'media',
      where: { filename: { equals: hashedFilename(name, data) } },
      limit: 1,
      depth: 0,
      pagination: false,
      overrideAccess: true,
    })
    if (existing.docs.length > 0) {
      this.reusedCount += 1
      return existing.docs[0].id
    }

    try {
      const doc = await this.payload.create({
        collection: 'media',
        data: { alt: '' },
        file: { data, mimetype, name, size: data.length },
        overrideAccess: true,
      })
      this.createdCount += 1
      return doc.id
    } catch (error) {
      if (error instanceof ValidationError || error instanceof FileUploadError) {
        const messages = payloadFieldErrors(error).map(({ message }) => message)
        return this.reject(ref, `คลังรูปไม่รับไฟล์นี้: ${messages.length > 0 ? messages.join('; ') : error.message}`)
      }
      throw error
    }
  }

  private reject(ref: string, reason: string): null {
    this.unsupported.push({ ref, reason })
    this.failures.set(ref, `ใช้รูป ${ref} ไม่ได้: ${reason}`)
    return null
  }
}
