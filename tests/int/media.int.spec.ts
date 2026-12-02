import fs from 'fs'
import path from 'path'
import type { Payload } from 'payload'
import sharp from 'sharp'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { pickImage } from '@/lib/mediaUrl'
import { makeImage, uploadImage } from '../helpers/images'
import { getTestPayload, resetDb } from '../helpers/testPayload'

let payload: Payload
const dir = () => path.resolve(process.env.MEDIA_DIR!)

describe('media library', () => {
  beforeAll(async () => {
    payload = await getTestPayload()
  })

  beforeEach(async () => {
    await resetDb(payload)
  })

  it('stores the original with a content hash and creates webp sizes', async () => {
    const doc = await uploadImage(payload, 'big.jpg', await makeImage({ width: 2400, height: 3840, format: 'jpeg' }), 'image/jpeg')
    expect(doc.filename).toMatch(/^big-[0-9a-f]{8}\.jpg$/)
    expect(doc.sizes?.slide?.width).toBe(1200)
    expect(doc.sizes?.thumb?.width).toBe(600)
    expect(doc.sizes?.card?.width).toBe(700)
    for (const f of [doc.filename, doc.sizes?.slide?.filename, doc.sizes?.thumb?.filename, doc.sizes?.card?.filename]) {
      expect(fs.existsSync(path.join(dir(), f!))).toBe(true)
    }
    expect(doc.sizes?.slide?.filename).toMatch(/\.webp$/)
    expect(pickImage(doc, 'slide')?.url).toBe('/media/' + encodeURIComponent(doc.sizes!.slide!.filename!))
  })
  it('serves a right-sized webp original without recompressing', async () => {
    const doc = await uploadImage(payload, 'promo.webp', await makeImage({ width: 1200, height: 1920, format: 'webp' }), 'image/webp')
    expect(pickImage(doc, 'slide')).toEqual({ url: '/media/' + encodeURIComponent(doc.filename!), width: 1200, height: 1920 })
  })
  it('never enlarges a small image', async () => {
    const doc = await uploadImage(payload, 'small.png', await makeImage({ width: 300, height: 200, format: 'png' }), 'image/png')
    expect(pickImage(doc, 'slide')!.width).toBeLessThanOrEqual(300)
    expect(pickImage(doc, 'thumb')!.width).toBeLessThanOrEqual(300)
  })
  it('keeps transparency in webp sizes', async () => {
    const doc = await uploadImage(payload, 'button.png', await makeImage({ width: 1600, height: 600, format: 'png', alpha: true }), 'image/png')
    const meta = await sharp(path.join(dir(), doc.sizes!.slide!.filename!)).metadata()
    expect(meta.hasAlpha).toBe(true)
  })
  it('gives different content a different filename', async () => {
    const a = await uploadImage(payload, 'same.jpg', await makeImage({ width: 800, height: 800, format: 'jpeg', seed: 1 }), 'image/jpeg')
    const b = await uploadImage(payload, 'same.jpg', await makeImage({ width: 800, height: 800, format: 'jpeg', seed: 2 }), 'image/jpeg')
    expect(a.filename).not.toBe(b.filename)
  })
  it.each(['02_หัตถการยอดฮิต-TH-030426.webp', 'Pro-Restylane-Pro-Fill&Firm-Tent-Card-TH.webp', '[Th]-TB-ตำแหน่งเลเซอร์-รักแร้.webp', 'name with space.webp'])('accepts the filename %s', async (name) => {
    const doc = await uploadImage(payload, name, await makeImage({ width: 1200, height: 1920, format: 'webp' }), 'image/webp')
    expect(fs.existsSync(path.join(dir(), doc.filename!))).toBe(true)
    expect(pickImage(doc, 'thumb')?.url.startsWith('/media/')).toBe(true)
  })
  it.each([[300, 200], [650, 400], [2400, 3840]])('gives each size its own file for a %ix%i upload', async (width, height) => {
    const doc = await uploadImage(payload, 'sizes.jpg', await makeImage({ width, height, format: 'jpeg' }), 'image/jpeg')
    const names = [doc.sizes?.slide?.filename, doc.sizes?.thumb?.filename, doc.sizes?.card?.filename]
    expect(names.every((n) => typeof n === 'string' && n.length > 0)).toBe(true)
    expect(new Set(names).size).toBe(3)
    for (const n of names) expect(fs.existsSync(path.join(dir(), n!))).toBe(true)
    expect(doc.sizes?.slide?.filename).toMatch(/-slide\.webp$/)
  })
  it('rejects a gif', async () => {
    await expect(uploadImage(payload, 'anim.gif', await makeImage({ width: 100, height: 100, format: 'gif' }), 'image/gif')).rejects.toThrow()
  })
  it('limits uploads to 20MB and lets anyone read media', async () => {
    expect(payload.config.upload.limits?.fileSize).toBe(20 * 1024 * 1024)
    await uploadImage(payload, 'public.webp', await makeImage({ width: 600, height: 600, format: 'webp' }), 'image/webp')
    expect((await payload.find({ collection: 'media', overrideAccess: false })).totalDocs).toBe(1)
  })
  it('returns null for a missing image', () => {
    expect(pickImage(null, 'slide')).toBeNull()
    expect(pickImage(42, 'card')).toBeNull()
  })
})
