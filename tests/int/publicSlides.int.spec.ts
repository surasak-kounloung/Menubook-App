import { describe, expect, it } from 'vitest'

import { hotspotStyle } from '@/public/hotspot'
import { initialSlides, slidesNear } from '@/public/slideLoading'

describe('initialSlides', () => {
  it('loads the first slide, its neighbour and the last slide (the loop shows it on the left)', () => {
    expect([...initialSlides(0)]).toEqual([])
    expect([...initialSlides(1)].sort((a, b) => a - b)).toEqual([0])
    expect([...initialSlides(2)].sort((a, b) => a - b)).toEqual([0, 1])
    expect([...initialSlides(4)].sort((a, b) => a - b)).toEqual([0, 1, 3])
    expect([...initialSlides(48)].sort((a, b) => a - b)).toEqual([0, 1, 47])
  })
})

describe('slidesNear', () => {
  it('reaches two slides each way, wrapping around', () => {
    expect(slidesNear(0, 48)).toEqual([46, 47, 0, 1, 2])
    expect(slidesNear(47, 48)).toEqual([45, 46, 47, 0, 1])
    expect(slidesNear(10, 48)).toEqual([8, 9, 10, 11, 12])
  })
  it('never repeats a slide in a short carousel', () => {
    expect(slidesNear(0, 3)).toEqual([1, 2, 0])
    expect(slidesNear(0, 1)).toEqual([0])
  })
})

describe('hotspotStyle', () => {
  it('keeps the legacy px values from 1200px up and the legacy vw values below', () => {
    expect(hotspotStyle({ x: 102, y: 180, width: 282, height: 282 })).toEqual({
      left: 'min(102px, 8.5vw)',
      top: 'min(180px, 15vw)',
      width: 'min(282px, 23.5vw)',
      height: 'min(282px, 23.5vw)',
    })
    expect(hotspotStyle({ x: 464, y: 1556, width: 282, height: 282 }).top).toBe('min(1556px, 129.6667vw)')
  })
})
