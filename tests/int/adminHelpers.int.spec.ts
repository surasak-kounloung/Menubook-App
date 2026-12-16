import { describe, expect, it } from 'vitest'

import { localeHref } from '@/lib/admin/localeHref'
import { countMoved, moveId } from '@/lib/admin/reviewOrderBoard'
import { checkUploadFile, mediaBatchUrl, parsePosition, slideSummary } from '@/lib/admin/slideCards'
import { starPoints } from '@/lib/admin/star'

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

describe('starPoints', () => {
  const points = (polygon: string) => polygon.split(' ').map((point) => point.split(',').map(Number))
  const distance = ([x, y]: number[], [cx, cy]: number[]) => Math.hypot(x - cx, y - cy)

  it('gives the large star of the Chinese flag: radius 3 at (5, 5), pointing up', () => {
    const star = points(starPoints(5, 5, 3, -Math.PI / 2))
    expect(star).toHaveLength(10)
    expect(star[0]).toEqual([5, 2])
    star.filter((_, k) => k % 2 === 0).forEach((tip) => expect(distance(tip, [5, 5])).toBeCloseTo(3, 2))
    // A regular five-pointed star: the inner corners lie at cos 72° / cos 36° of the outer radius.
    star.filter((_, k) => k % 2 === 1).forEach((corner) => expect(distance(corner, [5, 5])).toBeCloseTo(3 * 0.381966, 2))
  })

  it('points a small star at the large star', () => {
    const [tip] = points(starPoints(10, 2, 1, Math.atan2(5 - 2, 5 - 10)))
    // The tip lies on the line from the small star's centre to (5, 5), one unit from the centre.
    expect(distance(tip, [10, 2])).toBeCloseTo(1, 2)
    expect(distance(tip, [5, 5])).toBeCloseTo(Math.hypot(5, 3) - 1, 2)
  })
})

describe('moveId', () => {
  it('moves a card forward', () => expect(moveId([1, 2, 3, 4], 0, 3)).toEqual([2, 3, 4, 1]))
  it('moves a card back', () => expect(moveId([1, 2, 3, 4], 3, 0)).toEqual([4, 1, 2, 3]))
})

describe('countMoved', () => {
  it('counts nothing for the same order', () => expect(countMoved([1, 2, 3, 4], [1, 2, 3, 4])).toBe(0))
  it('counts the places that differ', () => expect(countMoved([1, 2, 3, 4], [2, 1, 3, 4])).toBe(2))
})
