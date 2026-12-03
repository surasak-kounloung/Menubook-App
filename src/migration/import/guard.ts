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
  const match = /\/([^/?#]+)(?:[?#].*)?$/.exec(databaseUrl ?? '')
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

export async function assertCanWrite(payload: Payload, opts: { fresh: boolean; confirmWipe: string | null }): Promise<void> {
  if (!opts.fresh) {
    if (await hasContent(payload)) {
      throw new MigrationError('content-exists', 'ฐานข้อมูลนี้มีเนื้อหาอยู่แล้ว จึงไม่นำเข้าซ้อนทับ (ใช้ --fresh เพื่อล้างก่อนนำเข้า)')
    }
    return
  }
  const name = databaseName(process.env.DATABASE_URL)
  if (opts.confirmWipe !== name) {
    throw new MigrationError(
      'wipe-not-confirmed',
      `การล้างเนื้อหาต้องยืนยันด้วย --confirm-wipe ตามด้วยชื่อฐานข้อมูลที่กำลังต่ออยู่ ซึ่งคือ "${name}"`,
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
    overrideAccess: true,
    context: { skipDeleteGuards: true },
  })
  if (errors.length > 0) {
    throw new Error(`could not delete from ${collection}: ${errors.map((e) => `#${String(e.id)} ${e.message}`).join('; ')}`)
  }
}
