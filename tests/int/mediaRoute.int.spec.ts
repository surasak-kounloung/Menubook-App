import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { GET } from '@/app/(frontend)/media/[...path]/route'

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>()
  return { ...actual, readFile: vi.fn(actual.readFile) }
})

const IMMUTABLE = 'public, max-age=31536000, immutable'
const dir = () => path.resolve(process.env.MEDIA_DIR!)
const written: string[] = []
const put = (name: string, content: string | Buffer = 'bytes') => {
  mkdirSync(path.dirname(path.join(dir(), name)), { recursive: true })
  writeFileSync(path.join(dir(), name), content)
  written.push(name.split('/')[0])
}
const call = (...segments: string[]) => GET(new Request('http://localhost/media/x'), { params: Promise.resolve({ path: segments }) })

describe('GET /media/[...path]', () => {
  beforeAll(() => mkdirSync(dir(), { recursive: true }))
  afterEach(() => {
    for (const name of written.splice(0)) rmSync(path.join(dir(), name), { force: true, recursive: true })
  })
  afterAll(() => vi.restoreAllMocks())

  it('serves an existing webp with the right headers and bytes', async () => {
    const bytes = Buffer.from([1, 2, 3, 4, 5, 250, 251])
    put('a.webp', bytes)
    const res = await call('a.webp')
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('image/webp')
    expect(res.headers.get('content-length')).toBe(String(bytes.length))
    expect(res.headers.get('cache-control')).toBe(IMMUTABLE)
    expect(Buffer.from(await res.arrayBuffer()).equals(readFileSync(path.join(dir(), 'a.webp')))).toBe(true)
  })

  it.each([
    ['a.jpg', 'image/jpeg'],
    ['a.jpeg', 'image/jpeg'],
    ['a.png', 'image/png'],
    ['X.WEBP', 'image/webp'],
  ])('serves %s as %s', async (name, type) => {
    put(name)
    const res = await call(name)
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe(type)
  })

  it('serves names containing % or ..', async () => {
    put('a%20b.webp')
    put('promo..final-1234abcd.webp')
    expect((await call('a%20b.webp')).status).toBe(200)
    expect((await call('promo..final-1234abcd.webp')).status).toBe(200)
  })

  it('serves a file from its date folder with the same headers as a flat one', async () => {
    const bytes = Buffer.from([9, 8, 7, 6])
    put('2026/12/09/x.webp', bytes)
    const res = await call('2026', '12', '09', 'x.webp')
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('image/webp')
    expect(res.headers.get('content-length')).toBe(String(bytes.length))
    expect(res.headers.get('cache-control')).toBe(IMMUTABLE)
    expect(Buffer.from(await res.arrayBuffer()).equals(bytes)).toBe(true)
  })

  it('still serves a flat file next to the date folders', async () => {
    put('x.webp')
    put('2026/12/09/x.webp')
    expect((await call('x.webp')).status).toBe(200)
  })

  it('answers 404 with an empty body for a bad date folder or name', async () => {
    put('2026/12/09/x.jpg')
    put('2026/12/09/.x.jpg')
    put('2026/12/09/x.gif')
    mkdirSync(path.join(dir(), '2026/12/09/dir.webp'), { recursive: true })
    const cases: string[][] = [
      ['2026', '13', '45', 'x.jpg'],
      ['2026', '12', '09', '..', 'x.jpg'],
      ['a', 'b', 'c', 'x.jpg'],
      ['2026', '12', '09', '.x.jpg'],
      ['2026', '12', 'x.jpg'],
      ['2026', '12', '09', 'x.gif'],
      ['2026', '12', '09'],
      ['2026', '12', '09', 'dir.webp'],
      ['2026', '12', '10', 'x.jpg'],
    ]
    for (const segments of cases) {
      const res = await call(...segments)
      expect(res.status, JSON.stringify(segments)).toBe(404)
      expect(await res.text()).toBe('')
    }
  })

  it('answers 404 with an empty body for bad or unknown names', async () => {
    put('note.txt')
    put('.hidden.webp')
    const cases: string[][] = [
      ['missing.webp'],
      ['a', 'b.webp'],
      [''],
      ['.'],
      ['..'],
      ['../.env'],
      ['..\\.env'],
      ['.hidden.webp'],
      ['a\0b.webp'],
      ['note.txt'],
    ]
    for (const segments of cases) {
      const res = await call(...segments)
      expect(res.status, JSON.stringify(segments)).toBe(404)
      expect(await res.text()).toBe('')
    }
  })

  it('answers 404 when the name is a directory', async () => {
    mkdirSync(path.join(dir(), 'folder.webp'), { recursive: true })
    written.push('folder.webp')
    expect((await call('folder.webp')).status).toBe(404)
  })

  it('surfaces an unexpected read error instead of answering 404', async () => {
    put('a.webp')
    const { readFile } = await import('node:fs/promises')
    // No portable way to provoke EACCES on a real file, so the read is stubbed for this one case.
    vi.mocked(readFile).mockRejectedValueOnce(Object.assign(new Error('denied'), { code: 'EACCES' }))
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    await expect(call('a.webp')).rejects.toThrow('denied')
    expect(log).toHaveBeenCalled()
    expect(String(log.mock.calls[0].join(' '))).toContain('a.webp')
    log.mockRestore()
  })
})
