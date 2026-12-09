import path from 'node:path'
import { describe, expect, it } from 'vitest'

import { dateFolder, isDateFolder, mediaFilePath } from '@/lib/mediaFolder'

describe('dateFolder', () => {
  it('uses Thai time, not the machine time zone', () => {
    expect(dateFolder(new Date('2026-12-09T16:59:59Z'))).toBe('2026/12/09')
    expect(dateFolder(new Date('2026-12-09T17:00:00Z'))).toBe('2026/12/10')
    expect(dateFolder(new Date('2026-12-31T17:30:00Z'))).toBe('2027/01/01')
    expect(dateFolder(new Date('2026-03-04T05:00:00Z'))).toBe('2026/03/04')
  })
})

describe('isDateFolder', () => {
  it('accepts only YYYY/MM/DD', () => {
    expect(isDateFolder('2026/12/09')).toBe(true)
    for (const bad of ['', '2026/13/09', '2026/12/32', '2026/00/09', '2026/12/00', '2026/1/9', '2026/12/09/', '/2026/12/09', '../2026/12/09', '2026\\12\\09', '2026/12'])
      expect(isDateFolder(bad), bad).toBe(false)
  })
})

describe('mediaFilePath', () => {
  const root = path.resolve('.tmp/test-media')
  it('joins root, folder and name', () => {
    expect(mediaFilePath(root, '', 'a.jpg')).toBe(path.join(root, 'a.jpg'))
    expect(mediaFilePath(root, null, 'a.jpg')).toBe(path.join(root, 'a.jpg'))
    expect(mediaFilePath(root, '2026/12/09', 'a b%.jpg')).toBe(path.join(root, '2026', '12', '09', 'a b%.jpg'))
  })
  it('refuses names and folders that could leave the root', () => {
    for (const name of ['', '.', '..', '.a.jpg', 'a/b.jpg', 'a\\b.jpg', 'a\0.jpg']) expect(mediaFilePath(root, '', name), name).toBeNull()
    for (const prefix of ['..', '2026/12/09/..', 'x', '2026/13/01']) expect(mediaFilePath(root, prefix, 'a.jpg'), prefix).toBeNull()
  })
})
