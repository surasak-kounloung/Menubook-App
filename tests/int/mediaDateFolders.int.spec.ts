import fs from 'fs'
import path from 'path'
import type { Payload } from 'payload'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { main, moveMediaToDateFolders } from '@/cli/mediaDateFolders'
import { mediaFilePath } from '@/lib/mediaFolder'
import { pickImage } from '@/lib/mediaUrl'
import type { Media } from '@/payload-types'
import { makeImage, uploadImage } from '../helpers/images'
import { getTestPayload, resetDb } from '../helpers/testPayload'

const FOLDER = '2026/12/09'
let payload: Payload
const root = () => path.resolve(process.env.MEDIA_DIR!)
const namesOf = (doc: Media) => [doc.filename, doc.sizes?.slide?.filename, doc.sizes?.thumb?.filename, doc.sizes?.card?.filename].filter((n): n is string => !!n)
const at = (prefix: string | null | undefined, name: string) => mediaFilePath(root(), prefix, name)!
const get = (id: number | string) => payload.findByID({ collection: 'media', id, depth: 0 })

/** Uploads with Task 2's code into a date folder, then puts the files back at the root with an empty prefix. */
async function flatImage(name: string, seed: number): Promise<Media> {
  const doc = await uploadImage(payload, name, await makeImage({ width: 1600, height: 900, format: 'jpeg', seed }), 'image/jpeg')
  for (const n of namesOf(doc)) fs.renameSync(at(doc.prefix, n), at('', n))
  await payload.db.updateOne({ collection: 'media', id: doc.id, data: { prefix: '' } })
  return get(doc.id)
}

/** Every file under the media root, relative, sorted. */
function listFiles(dir = root()): string[] {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? listFiles(path.join(dir, e.name)).map((f) => `${e.name}/${f}`) : [e.name]))
    .sort()
}

describe('media:date-folders', () => {
  beforeAll(async () => {
    payload = await getTestPayload()
  })
  beforeEach(async () => {
    await resetDb(payload)
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-01T03:00:00Z'))
  })
  afterEach(() => vi.useRealTimers())

  it('moves every file into the date folder and sets the prefix', async () => {
    const a = await flatImage('a.jpg', 1)
    const b = await flatImage('b.jpg', 2)
    expect(a.prefix).toBe('')
    const report = await moveMediaToDateFolders(payload, { folder: FOLDER, dryRun: false })
    expect(report).toEqual({ moved: 2, dbOnly: 0, skipped: 0, missing: [] })
    for (const id of [a.id, b.id]) {
      const doc = await get(id)
      expect(doc.prefix).toBe(FOLDER)
      expect(pickImage(doc, 'slide')!.url.startsWith('/media/2026/12/09/')).toBe(true)
      for (const n of namesOf(doc)) {
        expect(fs.existsSync(at(FOLDER, n))).toBe(true)
        expect(fs.existsSync(at('', n))).toBe(false)
      }
    }
  })

  it('does nothing on a second run', async () => {
    await flatImage('a.jpg', 1)
    await flatImage('b.jpg', 2)
    await moveMediaToDateFolders(payload, { folder: FOLDER, dryRun: false })
    const before = listFiles()
    const report = await moveMediaToDateFolders(payload, { folder: FOLDER, dryRun: false })
    expect(report).toEqual({ moved: 0, dbOnly: 0, skipped: 2, missing: [] })
    expect(listFiles()).toEqual(before)
  })

  it('changes nothing in a dry run', async () => {
    const a = await flatImage('a.jpg', 1)
    await flatImage('b.jpg', 2)
    const before = listFiles()
    const report = await moveMediaToDateFolders(payload, { folder: FOLDER, dryRun: true })
    expect(report).toEqual({ moved: 2, dbOnly: 0, skipped: 0, missing: [] })
    expect(listFiles()).toEqual(before)
    expect((await get(a.id)).prefix).toBe('')
  })

  it('finishes an interrupted run: files already in the folder only get the prefix', async () => {
    const a = await flatImage('a.jpg', 1)
    const b = await flatImage('b.jpg', 2)
    fs.mkdirSync(path.dirname(at(FOLDER, a.filename!)), { recursive: true })
    for (const n of namesOf(a)) fs.renameSync(at('', n), at(FOLDER, n))
    const before = listFiles()
    const report = await moveMediaToDateFolders(payload, { folder: FOLDER, dryRun: false })
    expect(report).toEqual({ moved: 1, dbOnly: 1, skipped: 0, missing: [] })
    expect((await get(a.id)).prefix).toBe(FOLDER)
    expect((await get(b.id)).prefix).toBe(FOLDER)
    expect(listFiles().filter((f) => f.startsWith(`${FOLDER}/`))).toEqual(listFiles().filter((f) => f.includes('/')))
    expect(before.length).toBe(listFiles().length)
  })

  it('finishes a run that stopped inside one document: some files moved, some still at the root', async () => {
    const a = await flatImage('a.jpg', 1)
    const all = namesOf(a)
    expect(all.length).toBe(4)
    fs.mkdirSync(path.dirname(at(FOLDER, a.filename!)), { recursive: true })
    for (const n of all.slice(0, 2)) fs.renameSync(at('', n), at(FOLDER, n))
    const report = await moveMediaToDateFolders(payload, { folder: FOLDER, dryRun: false })
    expect(report).toEqual({ moved: 1, dbOnly: 0, skipped: 0, missing: [] })
    expect((await get(a.id)).prefix).toBe(FOLDER)
    for (const n of all) {
      expect(fs.existsSync(at(FOLDER, n))).toBe(true)
      expect(fs.existsSync(at('', n))).toBe(false)
    }
  })

  it('reports only dbOnly when every file is already in the folder', async () => {
    const a = await flatImage('a.jpg', 1)
    fs.mkdirSync(path.dirname(at(FOLDER, a.filename!)), { recursive: true })
    for (const n of namesOf(a)) fs.renameSync(at('', n), at(FOLDER, n))
    const before = listFiles()
    expect(await moveMediaToDateFolders(payload, { folder: FOLDER, dryRun: false })).toEqual({ moved: 0, dbOnly: 1, skipped: 0, missing: [] })
    expect(listFiles()).toEqual(before)
  })

  it('leaves an image with a missing file alone and moves the others', async () => {
    const a = await flatImage('a.jpg', 1)
    const b = await flatImage('b.jpg', 2)
    const lost = a.sizes!.thumb!.filename!
    fs.rmSync(at('', lost))
    const report = await moveMediaToDateFolders(payload, { folder: FOLDER, dryRun: false })
    expect(report.moved).toBe(1)
    expect(report.missing).toEqual([{ id: a.id, files: [lost] }])
    expect((await get(a.id)).prefix).toBe('')
    for (const n of namesOf(a).filter((n) => n !== lost)) expect(fs.existsSync(at('', n))).toBe(true)
    expect((await get(b.id)).prefix).toBe(FOLDER)
  })

  it('does not move a file over a different file already at the target', async () => {
    const a = await flatImage('a.jpg', 1)
    fs.mkdirSync(path.dirname(at(FOLDER, a.filename!)), { recursive: true })
    fs.writeFileSync(at(FOLDER, a.filename!), 'other')
    const report = await moveMediaToDateFolders(payload, { folder: FOLDER, dryRun: false })
    expect(report.moved).toBe(0)
    expect(report.missing.map((m) => m.id)).toEqual([a.id])
    expect(fs.readFileSync(at(FOLDER, a.filename!), 'utf8')).toBe('other')
    expect(fs.existsSync(at('', a.filename!))).toBe(true)
    expect((await get(a.id)).prefix).toBe('')
  })

  describe('main', () => {
    const run = async (argv: string[]) => {
      const log = vi.spyOn(console, 'log').mockImplementation(() => {})
      const err = vi.spyOn(console, 'error').mockImplementation(() => {})
      try {
        const code = await main(argv)
        return { code, out: log.mock.calls.map((c) => c.join(' ')).join('\n'), err: err.mock.calls.map((c) => c.join(' ')).join('\n') }
      } finally {
        log.mockRestore()
        err.mockRestore()
      }
    }
    it.each([[['--date', '2026-02-30']], [['--date', '12/09/2026']], [['--date']], [['--bogus']]])('exits 1 for %j', async (argv) => {
      const { code, err } = await run(argv)
      expect(code).toBe(1)
      expect(err).toMatch(/[ก-๙]/)
    })
    it('exits 0 for a dry run and prints the summary and the restart reminder', async () => {
      await flatImage('a.jpg', 1)
      const { code, out } = await run(['--date', '2026-12-09', '--dry-run'])
      expect(code).toBe(0)
      expect(out).toContain('รีสตาร์ต App หลังย้าย เพื่อให้หน้าเว็บใช้ที่อยู่รูปใหม่')
      expect(listFiles().every((f) => !f.includes('/'))).toBe(true)
    })
    it('exits 2 and lists a missing document', async () => {
      const a = await flatImage('a.jpg', 1)
      fs.rmSync(at('', a.sizes!.card!.filename!))
      const { code, out } = await run(['--date', '2026-12-09'])
      expect(code).toBe(2)
      expect(out).toContain(String(a.id))
      expect(out).toContain(a.sizes!.card!.filename!)
    })
  })
})
