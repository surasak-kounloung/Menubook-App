import { describe, expect, it } from 'vitest'

import { buildPath, homePathOf, htmlLang, parsePath } from '@/lib/urls'
import type { PageRef } from '@/lib/urls'

const books = ['coolyag', 'picolaser']
const cases: Array<[string, PageRef]> = [
  ['/', { bookSlug: 'main', isRootBook: true, locale: 'th', type: 'home' }],
  ['/en/', { bookSlug: 'main', isRootBook: true, locale: 'en', type: 'home' }],
  ['/cn/promotion/', { bookSlug: 'main', isRootBook: true, locale: 'cn', type: 'slides', slug: 'promotion' }],
  ['/reviews/', { bookSlug: 'main', isRootBook: true, locale: 'th', type: 'reviews', slug: 'reviews' }],
  ['/coolyag/', { bookSlug: 'coolyag', isRootBook: false, locale: 'th', type: 'home' }],
  ['/coolyag/cn/position/armpits/', { bookSlug: 'coolyag', isRootBook: false, locale: 'cn', type: 'position', slug: 'armpits' }],
  ['/coolyag/evaluation-form/', { bookSlug: 'coolyag', isRootBook: false, locale: 'th', type: 'form', slug: 'evaluation-form' }],
  ['/picolaser/en/reviews/', { bookSlug: 'picolaser', isRootBook: false, locale: 'en', type: 'reviews', slug: 'reviews' }],
]

describe('url scheme', () => {
  it.each(cases)('builds %s', (path, ref) => {
    expect(buildPath(ref)).toBe(path)
  })

  it('parses book, locale and page path', () => {
    expect(parsePath([], books)).toEqual({ bookSlug: null, locale: 'th', pagePath: [] })
    expect(parsePath(['en'], books)).toEqual({ bookSlug: null, locale: 'en', pagePath: [] })
    expect(parsePath(['cn', 'promotion'], books)).toEqual({ bookSlug: null, locale: 'cn', pagePath: ['promotion'] })
    expect(parsePath(['coolyag', 'cn', 'position', 'armpits'], books)).toEqual({ bookSlug: 'coolyag', locale: 'cn', pagePath: ['position', 'armpits'] })
    expect(parsePath(['en', 'coolyag'], books)).toEqual({ bookSlug: null, locale: 'en', pagePath: ['coolyag'] })
    expect(parsePath(['EN'], books)).toEqual({ bookSlug: null, locale: 'th', pagePath: ['EN'] })
  })

  it('finds the home of the book and language a path starts with', () => {
    const cases: Array<[string[], string]> = [
      [[], '/'],
      [['nope'], '/'],
      [['en', 'nope'], '/en/'],
      [['coolyag', 'nope'], '/coolyag/'],
      [['coolyag', 'cn', 'position', 'nope'], '/coolyag/cn/'],
      [['en', 'coolyag', 'nope'], '/en/'],
      [['no-such-book', 'en', 'promotion'], '/'],
    ]
    for (const [segments, home] of cases) expect(homePathOf(segments, books), segments.join('/')).toBe(home)
  })

  it('maps locales to html lang', () => {
    expect([htmlLang('th'), htmlLang('en'), htmlLang('cn')]).toEqual(['th', 'en', 'zh'])
  })
})
