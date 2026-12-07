import { describe, expect, it } from 'vitest'

import { localeHref } from '@/lib/admin/localeHref'
import { checkUploadFile, mediaBatchUrl, parsePosition, slideSummary } from '@/lib/admin/slideCards'

describe('localeHref', () => {
  it('sets the locale on an empty query', () => expect(localeHref('', 'en')).toBe('?locale=en'))
  it('replaces the locale and keeps other parameters', () =>
    expect(localeHref('?locale=th&depth=1', 'cn')).toBe('?locale=cn&depth=1'))
  it('keeps nested where queries', () => {
    const params = new URLSearchParams(localeHref('?where[title][like]=pro&locale=th', 'en'))
    expect(params.get('locale')).toBe('en')
    expect(params.get('where[title][like]')).toBe('pro')
  })
})

describe('slideSummary', () => {
  it('counts hidden slides', () => expect(slideSummary(54, 6, 'th')).toBe('54 สไลด์ · ซ่อน 6 · กำลังแก้ภาษาไทย'))
  it('drops the hidden part when none are hidden', () => expect(slideSummary(9, 0, 'en')).toBe('9 สไลด์ · กำลังแก้ภาษาอังกฤษ'))
  it('names Chinese in Thai', () => expect(slideSummary(0, 0, 'cn')).toBe('0 สไลด์ · กำลังแก้ภาษาจีน'))
})

describe('mediaBatchUrl', () => {
  it('returns null for no ids', () => expect(mediaBatchUrl([])).toBeNull())
  it('dedupes and keeps order', () =>
    expect(mediaBatchUrl([3, 1, 3, '7'])).toBe('/api/media?depth=0&pagination=false&where[id][in]=3,1,7'))
})

describe('parsePosition', () => {
  it.each([['1', 3, 0], [' 3 ', 3, 2]])('accepts %s of %i', (input, n, index) => expect(parsePosition(input, n)).toEqual({ index }))
  it.each(['0', '4', '1.5', '', 'abc', '-1'])('refuses %s', (input) => expect(parsePosition(input, 3)).toEqual({ error: 'ใส่ตัวเลข 1–3' }))
})

describe('checkUploadFile', () => {
  it('accepts a 20MB webp', () => expect(checkUploadFile({ name: 'a.webp', type: 'image/webp', size: 20 * 1024 * 1024 })).toBeNull())
  it('refuses a gif', () => expect(checkUploadFile({ name: 'a.gif', type: 'image/gif', size: 10 })).toBe('a.gif: ใช้ได้เฉพาะไฟล์ JPG, PNG หรือ WebP'))
  it('refuses a file over 20MB', () =>
    expect(checkUploadFile({ name: 'b.jpg', type: 'image/jpeg', size: 20 * 1024 * 1024 + 1 })).toBe('b.jpg: ไฟล์ใหญ่เกิน 20MB'))
})
