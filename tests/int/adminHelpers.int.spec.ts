import { describe, expect, it } from 'vitest'

import { localeHref } from '@/lib/admin/localeHref'
import { mediaBatchUrl, slideSummary } from '@/lib/admin/slideCards'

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
