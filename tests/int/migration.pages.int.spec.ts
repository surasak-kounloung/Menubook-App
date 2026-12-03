import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  parseForm,
  parseHome,
  parseHomeBackgroundCss,
  parseHotspotCss,
  parsePosition,
  parseSlides,
} from '@/migration/legacy/parsePages'
import { buildLegacyFixture, read, type LegacyFixture } from '../helpers/legacyFixture'

let tmp: string
let fx: LegacyFixture

describe('legacy site: home, slides, position, form and css parsers', () => {
  beforeAll(async () => {
    tmp = await mkdtemp(path.join(os.tmpdir(), 'menubook-legacy-'))
    fx = await buildLegacyFixture(tmp)
  })

  afterAll(async () => {
    await rm(tmp, { recursive: true, force: true })
  })

  it('reads the main home page', () => {
    const home = parseHome(read(fx.root, 'en/index.html'), 'main')
    expect(home.banners).toEqual(['../assets/images/en/banner-1.jpg', '../assets/images/en/banner-2.jpg'])
    expect(home.background).toBeNull()
    expect(home.menuButtons).toEqual([
      { image: '../assets/images/en/btn-promotion.png', link: { href: '/en/promotion/', newTab: false }, label: null, labelAccent: null },
      { image: '../assets/images/en/btn-review.png', link: { href: '/en/reviews/', newTab: false }, label: null, labelAccent: null },
    ])
  })
  it('reads the coolyag home page with an external new-tab button', () => {
    const home = parseHome(read(fx.root, 'coolyag/cn/index.html'), 'coolyag')
    expect(home.background).toBe('../images/cn/bg-home.jpg')
    expect(home.menuButtons.map((b) => b.link)).toEqual([
      { href: '/coolyag/cn/promotion/', newTab: false },
      { href: 'https://docs.google.com/forms/d/FORM_ID/viewform?edit_requested=true', newTab: true },
      { href: '/coolyag/cn/knowledge/', newTab: false },
    ])
  })
  it('reads picolaser buttons whose anchor carries an extra class', () => {
    const home = parseHome(read(fx.root, 'picolaser/en/index.html'), 'picolaser')
    expect(home.background).toBe('../images/home/en/bg-home.jpg')
    expect(home.menuButtons).toEqual([
      { image: '../images/home/btn-promotion.png', link: { href: '/picolaser/en/promotion/', newTab: false }, label: 'Special', labelAccent: 'Promotion!' },
      { image: '../images/home/btn-review.png', link: { href: '/picolaser/en/reviews/', newTab: false }, label: 'Reviews', labelAccent: 'Before-After' },
    ])
  })
  it('keeps a commented-out slide in place as hidden', () => {
    const slides = parseSlides(read(fx.root, 'promotion/index.html'))
    expect(slides.map((s) => [path.posix.basename(s.image), s.visible])).toEqual([
      ['01_Cover_TH.webp', true], ['02_ซ่อน_TH.webp', false], ['03_โปร&ฟิลเลอร์_TH.webp', true], ['gone.webp', true],
    ])
    expect(slides.every((s) => s.hotspots.length === 0)).toBe(true)
  })
  it('reads hotspots with their names and language-specific links', () => {
    const slides = parseSlides(read(fx.root, 'coolyag/en/knowledge/index.html'))
    expect(slides).toHaveLength(2)
    expect(slides[1].hotspots).toEqual([
      { name: 'armpits', href: '/coolyag/en/position/armpits/' },
      { name: 'back', href: '/coolyag/en/position/back/' },
    ])
  })
  it('reads a position page', () => {
    expect(parsePosition(read(fx.root, 'coolyag/position/armpits/index.html'))).toEqual({ image: '../../images/th/position/[Th]-TB-ตำแหน่ง-รักแร้.webp', backLabel: 'ย้อนกลับ' })
    expect(parsePosition(read(fx.root, 'coolyag/cn/position/armpits/index.html')).backLabel).toBe('Go Back')
  })
  it('reads the evaluation form', () => {
    expect(parseForm(read(fx.root, 'coolyag/evaluation-form/index.html'))).toEqual({
      heading: 'รบกวนประเมินความประทับใจ',
      actionUrl: 'https://docs.google.com/forms/u/0/d/e/FORM_KEY/formResponse',
      fields: [
        { label: 'HN:', entryName: 'entry.657383325', type: 'text', options: [] },
        { label: 'พนักงานด้านหน้า', entryName: 'entry.1891674279', type: 'select', options: ['1', '2', '3'] },
      ],
      submitLabel: 'Submit', successMessage: 'Your response has been recorded.', errorMessage: 'There was an error submitting your response.',
    })
  })
  it('reads hotspot boxes from the desktop rules only', () => {
    expect(parseHotspotCss(read(fx.root, 'assets/css/promotion.css'))).toEqual({
      armpits: { x: 102, y: 180, width: 282, height: 282 },
      back: { x: 102, y: 1556, width: 282, height: 282 },
    })
  })
  it('reads the home background from css', () => {
    expect(parseHomeBackgroundCss(read(fx.root, 'assets/css/home.css'))).toBe('../images/bg-home.jpg')
    expect(parseHomeBackgroundCss('.other { color: red }')).toBeNull()
  })
  it('reads css rules that follow a comment', () => {
    expect(parseHomeBackgroundCss('/* home page */\n.bg-home {\n  /* the picture */\n  background-image: url(../images/bg-home.jpg);\n}')).toBe('../images/bg-home.jpg')
    const hotspots = '/* boxes; @media rules below are for tablets */\n.promotion-link-item { width: 282px; height: 282px; }\n/* back */\n.promotion-link-item.back { top: 1556px; left: 102px; }\n@media (max-width: 1199px) { .promotion-link-item.back { top: 1vw; } }'
    expect(parseHotspotCss(hotspots)).toEqual({ back: { x: 102, y: 1556, width: 282, height: 282 } })
  })
  it('reads css rules that follow @charset and @import statements', () => {
    expect(parseHomeBackgroundCss('@charset "UTF-8";\n@import url("fonts.css");\n.bg-home { background-image: url("../images/bg-home.jpg"); }')).toBe('../images/bg-home.jpg')
    expect(parseHotspotCss('@charset "UTF-8";.promotion-link-item { width: 282px; height: 282px; }.promotion-link-item.back { top: 1556px; left: 102px; }')).toEqual({ back: { x: 102, y: 1556, width: 282, height: 282 } })
  })
  it('reads an image whose attributes are in another order or have extras', () => {
    const html = '<section class="section-promotion"><div class="promotion-list"><div class="promotion-item"><img decoding="async" alt="x" src="a.webp"></div></div><div class="promotion-nav"></div></section>'
    expect(parseSlides(html).map((s) => s.image)).toEqual(['a.webp'])
  })
})
