import fs from 'node:fs'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import type { Payload } from 'payload'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { imageOrSkip } from '@/migration/import/books'
import { assertCanWrite, CONTENT_COLLECTIONS, databaseName, wipeContent } from '@/migration/import/guard'
import { MediaImporter } from '@/migration/import/media'
import { Collector } from '@/migration/report'
import { makeImage, uploadImage } from '../helpers/images'
import { buildLegacyFixture, type LegacyFixture } from '../helpers/legacyFixture'
import { createBook, createUser, getTestPayload, resetDb } from '../helpers/testPayload'

let payload: Payload
let tmp: string
let fx: LegacyFixture

describe('migration: write guard, content wipe and media importer', () => {
  beforeAll(async () => {
    payload = await getTestPayload()
  })

  beforeEach(async () => {
    await resetDb(payload)
    tmp = await mkdtemp(path.join(os.tmpdir(), 'menubook-legacy-'))
    fx = await buildLegacyFixture(tmp)
  })

  afterEach(async () => {
    await rm(tmp, { recursive: true, force: true })
  })

  it('reads the database name from the connection string', () => {
    expect(databaseName('postgres://u:p@127.0.0.1:5433/menubook_test')).toBe('menubook_test')
    expect(databaseName('postgres://u:p@host/menubook?sslmode=require')).toBe('menubook')
    expect(databaseName(undefined)).toBe('')
  })
  it('allows writing into an empty database without flags', async () => {
    await expect(assertCanWrite(payload, { fresh: false, confirmWipe: null })).resolves.toBeUndefined()
  })
  it('refuses to import on top of existing content', async () => {
    await createBook(payload, 'main', { isRoot: true })
    await expect(assertCanWrite(payload, { fresh: false, confirmWipe: null })).rejects.toMatchObject({ code: 'content-exists' })
  })
  it('refuses a wipe unless the database is named exactly', async () => {
    await createBook(payload, 'main', { isRoot: true })
    await expect(assertCanWrite(payload, { fresh: true, confirmWipe: null })).rejects.toMatchObject({ code: 'wipe-not-confirmed' })
    await expect(assertCanWrite(payload, { fresh: true, confirmWipe: 'menubook' })).rejects.toThrow(/menubook_test/)
    await expect(assertCanWrite(payload, { fresh: true, confirmWipe: 'menubook_test' })).resolves.toBeUndefined()
  })
  it('names the database when refusing to import on top of content', async () => {
    await createBook(payload, 'main', { isRoot: true })
    await expect(assertCanWrite(payload, { fresh: false, confirmWipe: null })).rejects.toThrow(/menubook_test/)
  })
  it('returns an empty name when the connection string has no database, never the credentials', () => {
    expect(databaseName('postgres://u:secret@host:5432/')).toBe('')
    expect(databaseName('postgres://u:secret@host:5432')).toBe('')
    expect(databaseName('postgres://u:secret@host:5432?sslmode=require')).toBe('')
  })
  it('refuses a wipe when the database name cannot be read, even with an empty confirmation', async () => {
    const original = process.env.DATABASE_URL
    try {
      process.env.DATABASE_URL = 'postgres://u:secret@host:5432/'
      await expect(assertCanWrite(payload, { fresh: true, confirmWipe: '' })).rejects.toMatchObject({ code: 'wipe-not-confirmed' })
    } finally {
      process.env.DATABASE_URL = original
    }
  })
  it('refuses a real import when the database name cannot be read', async () => {
    const original = process.env.DATABASE_URL
    try {
      process.env.DATABASE_URL = 'postgres://u:secret@host:5432/'
      await expect(assertCanWrite(payload, { fresh: false, confirmWipe: null })).rejects.toMatchObject({ code: 'database-unnamed', message: expect.stringMatching(/[ก-๙]/) })
    } finally {
      process.env.DATABASE_URL = original
    }
  })
  it('wipes without populating the documents it deletes', async () => {
    const img = await uploadImage(payload, 'a.webp', await makeImage({ width: 600, height: 600, format: 'webp' }), 'image/webp')
    const book = await createBook(payload, 'main', { isRoot: true })
    await payload.update({ collection: 'books', id: book.id, data: { home: { background: img.id } } })
    const deletes = vi.spyOn(payload, 'delete')
    try {
      await wipeContent(payload)
      expect(deletes.mock.calls.length).toBe(CONTENT_COLLECTIONS.length + 1)
      for (const [args] of deletes.mock.calls) expect(args).toMatchObject({ depth: 0 })
    } finally {
      deletes.mockRestore()
    }
  })
  it('wipes all content and media but keeps users', async () => {
    const admin = await createUser(payload, 'admin')
    const img = await uploadImage(payload, 'a.webp', await makeImage({ width: 600, height: 600, format: 'webp' }), 'image/webp')
    const book = await createBook(payload, 'main', { isRoot: true })
    await payload.update({ collection: 'books', id: book.id, data: { home: { background: img.id } } })
    await payload.create({ collection: 'slide-pages', data: { book: book.id, slug: 'promotion', locales: ['th', 'en', 'cn'], slides: [{ image: img.id }] } })
    await payload.updateGlobal({ slug: 'site-settings', data: { siteUrl: 'https://x.test', logo: img.id } })
    await wipeContent(payload)
    for (const c of [...CONTENT_COLLECTIONS, 'media'] as const) expect((await payload.count({ collection: c })).totalDocs).toBe(0)
    expect((await payload.findGlobal({ slug: 'site-settings', depth: 0 })).logo ?? null).toBeNull()
    expect((await payload.findByID({ collection: 'users', id: admin.id })).email).toBe(admin.email)
    // Files live in date folders; emptied folders may stay behind.
    expect(fs.readdirSync(path.resolve(process.env.MEDIA_DIR!), { recursive: true, withFileTypes: true }).filter((e) => e.isFile())).toEqual([])
  })
  it('wipes a database whose settings were never saved', async () => {
    await createBook(payload, 'main', { isRoot: true })
    await expect(wipeContent(payload)).resolves.toBeUndefined()
    expect((await payload.count({ collection: 'books' })).totalDocs).toBe(0)
  })
  it('imports an image once per reference and once per identical file', async () => {
    const media = new MediaImporter(payload, { legacyRoot: fx.root, wpUploadsRoot: fx.wpUploads })
    const a = await media.get('picolaser/images/reviews/th/BA-thumbnail-1.jpg')
    const again = await media.get('picolaser/images/reviews/th/BA-thumbnail-1.jpg')
    const sameBytes = await media.get('picolaser/images/reviews/en/BA-thumbnail-1.jpg')
    expect(a).not.toBeNull()
    expect(again).toBe(a)
    expect(sameBytes).toBe(a)
    expect([media.created, media.reused]).toEqual([1, 1])
    expect((await payload.count({ collection: 'media' })).totalDocs).toBe(1)
  })
  it('imports WordPress images from the local copy, including Thai names', async () => {
    const media = new MediaImporter(payload, { legacyRoot: fx.root, wpUploadsRoot: fx.wpUploads })
    const id = await media.get('https://www.example.com/wp-content/uploads/2024/04/review_ดริปวิตามิน-06.jpg')
    const doc = await payload.findByID({ collection: 'media', id: id! })
    expect(doc.filename).toMatch(/^review_ดริปวิตามิน-06-[0-9a-f]{8}\.jpg$/)
  })
  it('records missing and unsupported images and returns null', async () => {
    const media = new MediaImporter(payload, { legacyRoot: fx.root, wpUploadsRoot: null })
    expect(await media.get('assets/images/th/promotion/gone.webp')).toBeNull()
    expect(await media.get('assets/images/th/promotion/gone.webp')).toBeNull()
    expect(await media.get('https://www.example.com/wp-content/uploads/2024/04/b.jpg')).toBeNull()
    expect(await media.get('https://www.example.com/wp-content/uploads/2024/04/a.jpg')).toBeNull()
    expect(await media.get('https://example.com/x.jpg')).toBeNull()
    expect(media.missingLegacyFiles).toEqual(['assets/images/th/promotion/gone.webp'])
    expect(media.missingWpFiles).toEqual(['2024/04/a.jpg', '2024/04/b.jpg'])
    expect(media.unsupported).toHaveLength(1)
    expect((await payload.count({ collection: 'media' })).totalDocs).toBe(0)
  })
  it('refuses a file type the media library does not accept', async () => {
    await writeFile(path.join(fx.root, 'assets/images/anim.gif'), Buffer.from('GIF89a'))
    const media = new MediaImporter(payload, { legacyRoot: fx.root, wpUploadsRoot: null })
    expect(await media.get('assets/images/anim.gif')).toBeNull()
    expect(media.unsupported[0].ref).toBe('assets/images/anim.gif')
  })
  it('reports a .jpg that holds GIF bytes as refused by the media library, with its own message after a Thai prefix', async () => {
    await writeFile(path.join(fx.root, 'assets/images/fake.jpg'), await makeImage({ width: 1, height: 1, format: 'gif' }))
    const media = new MediaImporter(payload, { legacyRoot: fx.root, wpUploadsRoot: null })
    expect(await quietly(() => media.get('assets/images/fake.jpg'))).toBeNull()
    expect(media.unsupported).toEqual([{ ref: 'assets/images/fake.jpg', reason: expect.stringMatching(/^[ก-๙].*Invalid MIME type: image\/gif/) }])
    expect((await payload.count({ collection: 'media' })).totalDocs).toBe(0)
  })
  it('says in the skipped list whether an image was not found or refused by the media library', async () => {
    await writeFile(path.join(fx.root, 'assets/images/fake.jpg'), await makeImage({ width: 1, height: 1, format: 'gif' }))
    const media = new MediaImporter(payload, { legacyRoot: fx.root, wpUploadsRoot: null })
    const out = new Collector()
    expect(await imageOrSkip('assets/images/th/promotion/gone.webp', 'slide', '/promotion/', media, out)).toBeNull()
    expect(await quietly(() => imageOrSkip('assets/images/fake.jpg', 'slide', '/promotion/', media, out))).toBeNull()
    const [missing, refused] = out.skipped.map((entry) => entry.reason)
    expect(missing).toContain('assets/images/th/promotion/gone.webp')
    expect(missing).toContain('ไม่เจอ')
    expect(missing).not.toContain('คลังรูป')
    expect(refused).toContain('assets/images/fake.jpg')
    expect(refused).toContain('คลังรูปไม่รับไฟล์นี้')
    expect(refused).toContain('Invalid MIME type: image/gif')
    expect(refused).not.toContain('ไม่เจอ')
  })
})

/** Runs `action` with Payload's error log silenced: the media library logs every file it refuses. */
async function quietly<T>(action: () => Promise<T>): Promise<T> {
  const log = vi.spyOn(payload.logger, 'error').mockImplementation(() => undefined)
  try {
    return await action()
  } finally {
    log.mockRestore()
  }
}
