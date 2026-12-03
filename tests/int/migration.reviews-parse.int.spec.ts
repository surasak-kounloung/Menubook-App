import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { parseReviews } from '@/migration/legacy/parseReviews'
import { buildLegacyFixture, read, type LegacyFixture } from '../helpers/legacyFixture'

let tmp: string
let fx: LegacyFixture

const WP = 'https://www.example.com/wp-content/uploads/2024/04/'

describe('legacy site: reviews page parser', () => {
  beforeAll(async () => {
    tmp = await mkdtemp(path.join(os.tmpdir(), 'menubook-legacy-'))
    fx = await buildLegacyFixture(tmp)
  })

  afterAll(async () => {
    await rm(tmp, { recursive: true, force: true })
  })

  it('reads heading, buttons and filter groups', () => {
    const r = parseReviews(read(fx.root, 'reviews/index.html'))
    expect([r.heading, r.clearLabel, r.submitLabel]).toEqual(['รีวิว จากผู้รับบริการจริง', 'ล้างข้อมูล', 'ตกลง'])
    expect(r.groups).toEqual([
      { label: 'โปรแกรมฉีดฟิลเลอร์', twoColumn: true, options: [{ code: 'filler-undereye', label: 'ฟิลเลอร์ใต้ตา' }, { code: 'filler-marionette-line', label: 'ฟิลเลอร์ร่องน้ำหมาก' }] },
      { label: 'วิตามิน', twoColumn: false, options: [{ code: 'vitamin', label: 'ดริปวิตามิน' }] },
    ])
  })
  it('reads items in file order with the commented one hidden in place', () => {
    const r = parseReviews(read(fx.root, 'reviews/index.html'))
    expect(r.items.map((i) => [i.classes, i.visible])).toEqual([
      [['vitamin'], true], [['filler-undereye', 'filler-marionetteline'], true], [['filler-undereye'], false], [['sculptra'], true], [['filler-undereye'], true],
    ])
    expect(r.items[0]).toEqual({ classes: ['vitamin'], cardImage: WP + 'review_ดริปวิตามิน-06.jpg', alt: 'รีวิว ดริปวิตามิน', tags: ['ดริปวิตามิน'], popupImage: WP + 'review_ดริปวิตามิน-06-full.jpg', visible: true })
    expect(r.items[1].tags).toEqual(['ฟิลเลอร์ใต้ตา', 'ฟิลเลอร์ร่องน้ำหมาก'])
  })
  it('reads the translated pages with their own texts and local popups', () => {
    const en = parseReviews(read(fx.root, 'en/reviews/index.html'))
    const cn = parseReviews(read(fx.root, 'cn/reviews/index.html'))
    expect([en.heading, en.clearLabel, en.submitLabel]).toEqual(['Customer Reviews', 'Clear', 'Submit'])
    expect(cn.groups[0].options[0]).toEqual({ code: 'filler-undereye', label: '眼下玻尿酸' })
    expect(cn.items[0].popupImage).toBe('../../assets/images/reviews/cn/review-vitamin-CH.jpg')
    expect(cn.items[4].classes).toEqual(['filler-嘴唇-undereye'])
    expect(en.items.map((i) => i.cardImage)).toEqual(parseReviews(read(fx.root, 'reviews/index.html')).items.map((i) => i.cardImage))
  })
  it('reads a book whose review images are local files', () => {
    const r = parseReviews(read(fx.root, 'picolaser/en/reviews/index.html'))
    expect(r.items).toHaveLength(2)
    expect(r.items[0].cardImage).toBe('../../images/reviews/en/BA-thumbnail-1.jpg')
    expect(r.groups).toEqual([{ label: 'Laser Programs', twoColumn: false, options: [{ code: 'sylfirm-xtra', label: 'Sylfirm Xtra' }] }])
  })
  it('treats a missing alt as an empty string', () => {
    const html = '<section class="section-review-beforeafter"><div class="review-beforeafter-list"><div class="review-beforeafter-item a"><div class="review-beforeafter-item-img"><img src="c.jpg"></div><div class="review-beforeafter-item-detail"><div class="review-beforeafter-item-tag"></div><button class="review-beforeafter-btn" data-popup="p.jpg"></button></div></div></div></section>'
    expect(parseReviews(html).items).toEqual([{ classes: ['a'], cardImage: 'c.jpg', alt: '', tags: [], popupImage: 'p.jpg', visible: true }])
  })
})
