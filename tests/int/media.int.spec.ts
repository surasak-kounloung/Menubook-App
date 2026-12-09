import fs from 'fs'
import path from 'path'
import { createLocalReq, Forbidden, type Payload } from 'payload'
import sharp from 'sharp'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { hashedFilename } from '@/lib/hashedFilename'
import { mediaFilePath } from '@/lib/mediaFolder'
import { pickImage } from '@/lib/mediaUrl'
import type { Media } from '@/payload-types'
import { expectApiError } from '../helpers/expectApiError'
import { makeImage, uploadImage } from '../helpers/images'
import { createUser, getTestPayload, resetDb } from '../helpers/testPayload'

let payload: Payload
const dir = () => path.resolve(process.env.MEDIA_DIR!)
/** Where a document's file `name` is stored: its date folder under MEDIA_DIR. */
const fileOf = (doc: Media, name: string): string => {
  const file = mediaFilePath(dir(), doc.prefix, name)
  // A null path would make every "file is gone" check pass for the wrong reason.
  expect(file, `${name} in "${doc.prefix}"`).not.toBeNull()
  return file!
}

describe('media library', () => {
  beforeAll(async () => {
    payload = await getTestPayload()
  })

  beforeEach(async () => {
    await resetDb(payload)
  })

  // Only Date is faked: sharp and Payload keep their real timers.
  const at = (iso: string) => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(iso)) }
  afterEach(() => vi.useRealTimers())

  const names = (doc: Media) => [doc.filename, doc.sizes?.slide?.filename, doc.sizes?.thumb?.filename, doc.sizes?.card?.filename]

  it('stores the original with a content hash and creates webp sizes', async () => {
    at('2026-12-09T03:00:00Z')
    const doc = await uploadImage(payload, 'big.jpg', await makeImage({ width: 2400, height: 3840, format: 'jpeg' }), 'image/jpeg')
    expect(doc.filename).toMatch(/^big-[0-9a-f]{8}\.jpg$/)
    expect(doc.sizes?.slide?.width).toBe(1200)
    expect(doc.sizes?.thumb?.width).toBe(600)
    expect(doc.sizes?.card?.width).toBe(700)
    for (const f of [doc.filename, doc.sizes?.slide?.filename, doc.sizes?.thumb?.filename, doc.sizes?.card?.filename]) {
      expect(fs.existsSync(fileOf(doc, f!))).toBe(true)
    }
    expect(doc.sizes?.slide?.filename).toMatch(/\.webp$/)
    expect(doc.prefix).toBe('2026/12/09')
    expect(pickImage(doc, 'slide')?.url).toBe('/media/2026/12/09/' + encodeURIComponent(doc.sizes!.slide!.filename!))
  })
  it('keeps a flat /media/<file> URL for a document with an empty prefix', () => {
    const doc = { filename: 'old 1.webp', mimeType: 'image/webp', width: 800, height: 600, prefix: '' } as Media
    expect(pickImage(doc, 'slide')).toEqual({ url: '/media/old%201.webp', width: 800, height: 600 })
  })
  it('serves a right-sized webp original without recompressing', async () => {
    const doc = await uploadImage(payload, 'promo.webp', await makeImage({ width: 1200, height: 1920, format: 'webp' }), 'image/webp')
    expect(pickImage(doc, 'slide')).toEqual({ url: `/media/${doc.prefix}/` + encodeURIComponent(doc.filename!), width: 1200, height: 1920 })
  })
  it('never enlarges a small image', async () => {
    const doc = await uploadImage(payload, 'small.png', await makeImage({ width: 300, height: 200, format: 'png' }), 'image/png')
    expect(pickImage(doc, 'slide')!.width).toBeLessThanOrEqual(300)
    expect(pickImage(doc, 'thumb')!.width).toBeLessThanOrEqual(300)
  })
  it('keeps transparency in webp sizes', async () => {
    const doc = await uploadImage(payload, 'button.png', await makeImage({ width: 1600, height: 600, format: 'png', alpha: true }), 'image/png')
    const meta = await sharp(fileOf(doc, doc.sizes!.slide!.filename!)).metadata()
    expect(meta.hasAlpha).toBe(true)
  })
  it('gives different content a different filename', async () => {
    const a = await uploadImage(payload, 'same.jpg', await makeImage({ width: 800, height: 800, format: 'jpeg', seed: 1 }), 'image/jpeg')
    const b = await uploadImage(payload, 'same.jpg', await makeImage({ width: 800, height: 800, format: 'jpeg', seed: 2 }), 'image/jpeg')
    expect(a.filename).not.toBe(b.filename)
  })
  it.each(['02_หัตถการยอดฮิต-TH-030426.webp', 'Pro-Restylane-Pro-Fill&Firm-Tent-Card-TH.webp', '[Th]-TB-ตำแหน่งเลเซอร์-รักแร้.webp', 'name with space.webp'])('accepts the filename %s', async (name) => {
    const doc = await uploadImage(payload, name, await makeImage({ width: 1200, height: 1920, format: 'webp' }), 'image/webp')
    expect(fs.existsSync(fileOf(doc, doc.filename!))).toBe(true)
    expect(pickImage(doc, 'thumb')?.url.startsWith('/media/')).toBe(true)
  })
  it.each([[300, 200], [650, 400], [2400, 3840]])('gives each size its own file for a %ix%i upload', async (width, height) => {
    const doc = await uploadImage(payload, 'sizes.jpg', await makeImage({ width, height, format: 'jpeg' }), 'image/jpeg')
    const sizeNames = [doc.sizes?.slide?.filename, doc.sizes?.thumb?.filename, doc.sizes?.card?.filename]
    expect(sizeNames.every((n) => typeof n === 'string' && n.length > 0)).toBe(true)
    expect(new Set(sizeNames).size).toBe(3)
    for (const n of sizeNames) expect(fs.existsSync(fileOf(doc, n!))).toBe(true)
    expect(doc.sizes?.slide?.filename).toMatch(/-slide\.webp$/)
  })
  it('rejects a gif', async () => {
    await expect(uploadImage(payload, 'anim.gif', await makeImage({ width: 100, height: 100, format: 'gif' }), 'image/gif')).rejects.toThrow()
  })
  it('limits uploads to 20MB and lets only staff read media documents', async () => {
    expect(payload.config.upload.limits?.fileSize).toBe(20 * 1024 * 1024)
    await uploadImage(payload, 'public.webp', await makeImage({ width: 600, height: 600, format: 'webp' }), 'image/webp')
    await expect(payload.find({ collection: 'media', overrideAccess: false })).rejects.toBeInstanceOf(Forbidden)
    const editor = await createUser(payload, 'editor')
    expect((await payload.find({ collection: 'media', overrideAccess: false, user: editor })).totalDocs).toBe(1)
  })
  it('turns off the admin crop and focal-point tools', () => {
    expect(payload.collections.media.config.upload.crop).toBe(false)
    expect(payload.collections.media.config.upload.focalPoint).toBe(false)
  })
  it('gives a replaced file a new hashed name and removes the old files', async () => {
    const before = await uploadImage(payload, 'swap.jpg', await makeImage({ width: 2400, height: 2400, format: 'jpeg', seed: 1 }), 'image/jpeg')
    const data = await makeImage({ width: 2400, height: 2400, format: 'jpeg', seed: 2 })
    const after = await payload.update({ collection: 'media', id: before.id, data: {}, file: { data, mimetype: 'image/jpeg', name: 'swap.jpg', size: data.length } })
    expect(after.filename).toMatch(/^swap-[0-9a-f]{8}\.jpg$/)
    for (const [index, name] of names(after).entries()) {
      expect(name).toBeTruthy()
      expect(name).not.toBe(names(before)[index])
      expect(fs.existsSync(fileOf(after, name!))).toBe(true)
    }
    for (const name of names(before)) expect(fs.existsSync(fileOf(before, name!))).toBe(false)
  })
  it('stores an upload and its sizes in the Thai date folder', async () => {
    at('2026-12-09T17:30:00Z') // 00:30 on 10 Dec in Thailand
    const doc = await uploadImage(payload, 'night.jpg', await makeImage({ width: 2400, height: 2400, format: 'jpeg' }), 'image/jpeg')
    expect(doc.prefix).toBe('2026/12/10')
    for (const name of names(doc)) expect(fs.existsSync(path.join(dir(), '2026', '12', '10', name!))).toBe(true)
    expect(fs.readdirSync(dir()).filter((e) => e !== '2026')).toEqual([])
  })
  it('keeps the same picture uploaded on two days apart', async () => {
    const data = await makeImage({ width: 2400, height: 2400, format: 'jpeg', seed: 7 })
    at('2026-12-09T03:00:00Z')
    const first = await uploadImage(payload, 'same.jpg', data, 'image/jpeg')
    at('2026-12-10T03:00:00Z')
    const second = await uploadImage(payload, 'same.jpg', data, 'image/jpeg')
    expect(second.filename).toBe(first.filename)
    expect([first.prefix, second.prefix]).toEqual(['2026/12/09', '2026/12/10'])
    await payload.delete({ collection: 'media', id: first.id, overrideAccess: true })
    for (const name of names(first)) expect(fs.existsSync(fileOf(first, name!))).toBe(false)
    for (const name of names(second)) expect(fs.existsSync(fileOf(second, name!))).toBe(true)
  })
  it('puts a replacement file in the folder of its own day and removes the old files', async () => {
    at('2026-12-09T03:00:00Z')
    const before = await uploadImage(payload, 'swap.jpg', await makeImage({ width: 2400, height: 2400, format: 'jpeg', seed: 1 }), 'image/jpeg')
    at('2026-12-11T03:00:00Z')
    const data = await makeImage({ width: 2400, height: 2400, format: 'jpeg', seed: 2 })
    const after = await payload.update({ collection: 'media', id: before.id, data: {}, file: { data, mimetype: 'image/jpeg', name: 'swap.jpg', size: data.length }, overrideAccess: true })
    expect(after.prefix).toBe('2026/12/11')
    for (const name of names(after)) expect(fs.existsSync(fileOf(after, name!))).toBe(true)
    for (const name of names(before)) expect(fs.existsSync(fileOf(before, name!))).toBe(false)
  })
  it('does not move the files when only the description changes', async () => {
    at('2026-12-09T03:00:00Z')
    const doc = await uploadImage(payload, 'alt.jpg', await makeImage({ width: 800, height: 800, format: 'jpeg' }), 'image/jpeg')
    at('2026-12-12T03:00:00Z')
    const updated = await payload.update({ collection: 'media', id: doc.id, data: { alt: 'คำอธิบาย' }, overrideAccess: true })
    expect(updated.prefix).toBe('2026/12/09')
    for (const name of names(doc)) expect(fs.existsSync(path.join(dir(), '2026', '12', '09', name!))).toBe(true)
  })
  it('cannot be duplicated (the copy would keep the source folder and fetch its file over HTTP)', async () => {
    const doc = await uploadImage(payload, 'dup.jpg', await makeImage({ width: 800, height: 800, format: 'jpeg' }), 'image/jpeg')
    await expect(payload.duplicate({ collection: 'media', id: doc.id, overrideAccess: true })).rejects.toThrow(/cannot be duplicated/)
    expect((await payload.find({ collection: 'media', limit: 10, overrideAccess: true })).totalDocs).toBe(1)
  })
  it('keeps the stored folder when an update without a file sends a prefix', async () => {
    at('2026-12-09T03:00:00Z')
    const doc = await uploadImage(payload, 'keep.jpg', await makeImage({ width: 800, height: 800, format: 'jpeg' }), 'image/jpeg')
    const updated = await payload.update({ collection: 'media', id: doc.id, data: { prefix: '2026/12/10', alt: 'x' } as never, overrideAccess: true })
    expect(updated.alt).toBe('x')
    expect(updated.prefix).toBe('2026/12/09')
    const stored = await payload.findByID({ collection: 'media', id: doc.id, depth: 0, overrideAccess: true })
    expect(stored.prefix).toBe('2026/12/09')
    for (const name of names(doc)) expect(fs.existsSync(path.join(dir(), '2026', '12', '09', name!))).toBe(true)
  })
  it('never stores an _objectKey sent on create or update', async () => {
    at('2026-12-09T03:00:00Z')
    const data = await makeImage({ width: 800, height: 800, format: 'jpeg', seed: 3 })
    const doc = await payload.create({ collection: 'media', data: { _objectKey: 'evil' } as never, file: { data, mimetype: 'image/jpeg', name: 'key.jpg', size: data.length }, overrideAccess: true })
    expect((doc as unknown as { _objectKey?: string })._objectKey ?? '').toBe('')
    expect(doc.prefix).toBe('2026/12/09')
    for (const name of names(doc)) expect(fs.existsSync(path.join(dir(), '2026', '12', '09', name!))).toBe(true)
    const next = await makeImage({ width: 800, height: 800, format: 'jpeg', seed: 4 })
    const after = await payload.update({ collection: 'media', id: doc.id, data: { _objectKey: 'evil' } as never, file: { data: next, mimetype: 'image/jpeg', name: 'key.jpg', size: next.length }, overrideAccess: true })
    expect((after as unknown as { _objectKey?: string })._objectKey ?? '').toBe('')
    for (const name of names(after)) expect(fs.existsSync(path.join(dir(), '2026', '12', '09', name!))).toBe(true)
    const plain = await payload.update({ collection: 'media', id: doc.id, data: { _objectKey: 'evil', alt: 'y' } as never, overrideAccess: true })
    expect((plain as unknown as { _objectKey?: string })._objectKey ?? '').toBe('')
    expect(fs.readdirSync(path.join(dir(), '2026', '12', '09')).length).toBe(4)
  })
  it('lets staff open a dated file through the storage handler of /api/media/file', async () => {
    at('2026-12-09T03:00:00Z')
    const doc = await uploadImage(payload, 'open.jpg', await makeImage({ width: 800, height: 800, format: 'jpeg' }), 'image/jpeg')
    const [handler] = payload.collections.media.config.upload.handlers!
    const req = await createLocalReq({ user: await createUser(payload, 'editor') }, payload)
    // Without the document, as for a URL with no ?prefix: the handler finds the folder itself.
    const open = (filename: string) => handler(req, { doc: undefined as never, params: { collection: 'media', filename } }) as Promise<Response>
    const res = await open(doc.sizes!.thumb!.filename!)
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('image/webp')
    expect(res.headers.get('cache-control')).toBe('public, max-age=31536000, immutable')
    expect(Buffer.from(await res.arrayBuffer()).equals(fs.readFileSync(fileOf(doc, doc.sizes!.thumb!.filename!)))).toBe(true)
    expect((await open('gone.jpg')).status).toBe(404)
  })
  it('never fetches an upload from a URL', async () => {
    const editor = await createUser(payload, 'editor')
    await expectApiError(
      payload.create({ collection: 'media', data: { url: 'http://127.0.0.1:9/remote.jpg', filename: 'remote.jpg' }, user: editor, overrideAccess: false }),
      400,
      'disabled',
    )
    expect(payload.collections.media.config.upload.pasteURL).toBe(false)
  })
  it('returns null for a missing image', () => {
    expect(pickImage(null, 'slide')).toBeNull()
    expect(pickImage(42, 'card')).toBeNull()
  })
})

describe('hashedFilename', () => {
  const data = Buffer.from('content')
  const hash = hashedFilename('x.webp', data).slice(2, 10)
  it('only adds the hash to an ordinary name', () => {
    expect(hashedFilename('promo..final.webp', data)).toBe(`promo..final-${hash}.webp`)
    expect(hashedFilename('ลด50%.jpg', data)).toBe(`ลด50%-${hash}.jpg`)
  })
  it('strips leading dots from the base name', () => {
    expect(hashedFilename('.hidden.webp', data)).toBe(`hidden-${hash}.webp`)
    expect(hashedFilename('...a.png', data)).toBe(`a-${hash}.png`)
  })
  it('uses "file" when only dots are left before the extension', () => {
    expect(hashedFilename('..webp', data)).toBe(`file-${hash}.webp`)
    expect(hashedFilename('.webp', data)).toBe(`file-${hash}.webp`)
  })
})
