import { describe, expect, it } from 'vitest'

import { matchReviews } from '@/public/reviewFilter'

const reviews = [
  { id: 'r1', categoryIds: ['u'], tags: ['ฟิลเลอร์ใต้ตา'] },
  { id: 'r2', categoryIds: ['t'], tags: ['ฟิลเลอร์ขมับ (C++)'] },
  { id: 'r3', categoryIds: ['j'], tags: ['โบท็อกซ์ลดกราม', 'ปรับรูปหน้า'] },
  { id: 'r6', categoryIds: ['u', 'j'], tags: ['Filler ใต้ตา'] },
]
const ids = (list: Array<{ id: string }>) => list.map((r) => r.id)

describe('matchReviews', () => {
  it('shows everything for no query, an empty filter and an empty search', () => {
    expect(ids(matchReviews(reviews, { kind: 'all' }))).toEqual(['r1', 'r2', 'r3', 'r6'])
    expect(ids(matchReviews(reviews, { kind: 'filter', categoryIds: [] }))).toEqual(['r1', 'r2', 'r3', 'r6'])
    expect(ids(matchReviews(reviews, { kind: 'search', text: '' }))).toEqual(['r1', 'r2', 'r3', 'r6'])
  })
  it('keeps reviews in any of the chosen categories', () => {
    expect(ids(matchReviews(reviews, { kind: 'filter', categoryIds: ['u', 'j'] }))).toEqual(['r1', 'r3', 'r6'])
  })
  it('searches the labels as plain text, ignoring case', () => {
    expect(ids(matchReviews(reviews, { kind: 'search', text: '(c++' }))).toEqual(['r2'])
    expect(ids(matchReviews(reviews, { kind: 'search', text: 'FILLER' }))).toEqual(['r6'])
    expect(ids(matchReviews(reviews, { kind: 'search', text: 'ใต้ตา' }))).toEqual(['r1', 'r6'])
    expect(ids(matchReviews(reviews, { kind: 'search', text: '.*' }))).toEqual([])
  })
  it('matches across the labels of one card', () => {
    expect(ids(matchReviews(reviews, { kind: 'search', text: 'กราม ปรับ' }))).toEqual(['r3'])
  })
})
