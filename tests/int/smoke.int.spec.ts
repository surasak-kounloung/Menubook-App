import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import type { Payload } from 'payload'
import { describe, expect, it, vi } from 'vitest'

import { getTestPayload, resetDb } from '../helpers/testPayload'

describe('test harness', () => {
  it('uses the test database', () => {
    expect(process.env.DATABASE_URL).toMatch(/\/menubook_test$/)
  })

  it('boots Payload and resets to an empty database', async () => {
    const payload = await getTestPayload()
    await resetDb(payload)
    expect((await payload.count({ collection: 'users' })).totalDocs).toBe(0)
  })

  it('refuses to empty a media folder outside the project .tmp folder', async () => {
    const payload = await getTestPayload()
    const outside = await mkdtemp(path.join(os.tmpdir(), 'menubook-guard-'))
    await writeFile(path.join(outside, 'keep.webp'), 'keep')
    const saved = process.env.MEDIA_DIR
    process.env.MEDIA_DIR = outside
    try {
      await expect(resetDb(payload)).rejects.toThrow(/MEDIA_DIR/)
      expect(await readdir(outside)).toEqual(['keep.webp'])
    } finally {
      process.env.MEDIA_DIR = saved
      await rm(outside, { recursive: true, force: true })
    }
  })

  it('stops when a bulk delete reports errors', async () => {
    const payload = await getTestPayload()
    const failing = { docs: [], errors: [{ id: 1, message: 'cannot delete' }] } as unknown as Awaited<ReturnType<Payload['delete']>>
    const remove = vi.spyOn(payload, 'delete').mockResolvedValueOnce(failing)
    try {
      await expect(resetDb(payload)).rejects.toThrow('cannot delete')
    } finally {
      remove.mockRestore()
    }
  })
})
