import type { CollectionSlug, Payload } from 'payload'

import { MigrationError } from './errors'

/** Content collections in an order that can be deleted: dependants before what they point to. */
export const CONTENT_COLLECTIONS: CollectionSlug[] = [
  'reviews',
  'review-pages',
  'review-categories',
  'slide-pages',
  'position-pages',
  'form-pages',
  'books',
]

/** The database name of a connection string, or '' when there is none. */
export function databaseName(databaseUrl: string | undefined): string {
  // The name is the first path segment after the host; a URL without one has no readable name.
  const match = /^[a-z][a-z0-9+.-]*:\/\/[^/?#]*\/([^/?#]+)/i.exec(databaseUrl ?? '')
  if (!match) return ''
  try {
    return decodeURIComponent(match[1])
  } catch {
    return match[1]
  }
}

export async function hasContent(payload: Payload): Promise<boolean> {
  for (const collection of [...CONTENT_COLLECTIONS, 'media' as const]) {
    const { totalDocs } = await payload.count({ collection, overrideAccess: true })
    if (totalDocs > 0) return true
  }
  return false
}

/** Refuses a write the person cannot check: a database whose name cannot be read, one with content, an unconfirmed wipe. */
export async function assertCanWrite(payload: Payload, opts: { fresh: boolean; confirmWipe: string | null }): Promise<void> {
  const name = databaseName(process.env.DATABASE_URL)
  if (!opts.fresh) {
    if (name === '') {
      throw new MigrationError(
        'database-unnamed',
        'อ่านชื่อฐานข้อมูลที่กำลังต่ออยู่จาก DATABASE_URL ไม่ได้ จึงไม่นำเข้า (DATABASE_URL ต้องลงท้ายด้วย /ชื่อฐานข้อมูล)',
      )
    }
    if (await hasContent(payload)) {
      throw new MigrationError(
        'content-exists',
        `ฐานข้อมูล "${name}" มีเนื้อหาอยู่แล้ว จึงไม่นำเข้าซ้อนทับ (ใช้ --fresh เพื่อล้างก่อนนำเข้า)`,
      )
    }
    return
  }
  if (name === '' || opts.confirmWipe !== name) {
    throw new MigrationError(
      'wipe-not-confirmed',
      name === ''
        ? 'อ่านชื่อฐานข้อมูลที่กำลังต่ออยู่จาก DATABASE_URL ไม่ได้ จึงไม่ล้างเนื้อหา'
        : `การล้างเนื้อหาต้องยืนยันด้วย --confirm-wipe ตามด้วยชื่อฐานข้อมูลที่กำลังต่ออยู่ ซึ่งคือ "${name}"`,
    )
  }
}

/** Deletes all content and media (not users). Delete guards are skipped on purpose; the order respects foreign keys. */
export async function wipeContent(payload: Payload): Promise<void> {
  for (const collection of CONTENT_COLLECTIONS) await deleteAll(payload, collection)

  // A settings record that was never saved has no siteUrl and cannot be saved, so only touch it when it holds an image.
  const settings = await payload.findGlobal({ slug: 'site-settings', depth: 0, overrideAccess: true })
  if (settings.logo != null || settings.favicon != null || settings.ogImage != null) {
    await payload.updateGlobal({
      slug: 'site-settings',
      data: { logo: null, favicon: null, ogImage: null },
      overrideAccess: true,
      context: { skipDeleteGuards: true },
    })
  }

  await deleteAll(payload, 'media')
}

async function deleteAll(payload: Payload, collection: CollectionSlug): Promise<void> {
  const { errors } = await payload.delete({
    collection,
    where: { id: { exists: true } },
    // The deleted documents are not read; populating their relations would only cost queries.
    depth: 0,
    overrideAccess: true,
    context: { skipDeleteGuards: true },
  })
  if (errors.length > 0) {
    throw new Error(`could not delete from ${collection}: ${errors.map((e) => `#${String(e.id)} ${e.message}`).join('; ')}`)
  }
}
