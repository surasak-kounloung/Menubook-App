import { describe, expect, it } from 'vitest'

import { localeHref } from '@/lib/admin/localeHref'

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
