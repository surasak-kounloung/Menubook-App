import type { AddressInfo } from 'node:net'
import { existsSync } from 'node:fs'
import path from 'node:path'

import { PNG } from 'pngjs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { compareShots } from '../visual/compare'
import { createLegacyServer } from '../visual/legacyServer'
import { legacyUrlPaths } from '../visual/legacyUrls'

const LEGACY = path.resolve('..')
const hasLegacy = existsSync(path.join(LEGACY, 'index.html'))
const DIFF = path.resolve('.tmp/visual-harness-diff.png')

function png(width: number, height: number, paint?: (x: number, y: number) => [number, number, number]): Buffer {
  const image = new PNG({ width, height })
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const [r, g, b] = paint ? paint(x, y) : [255, 255, 255]
      const i = (y * width + x) * 4
      image.data[i] = r
      image.data[i + 1] = g
      image.data[i + 2] = b
      image.data[i + 3] = 255
    }
  return PNG.sync.write(image)
}

describe('compareShots', () => {
  it('finds no difference between identical images', () => {
    expect(compareShots(png(20, 10), png(20, 10), DIFF)).toEqual({ ratio: 0, sameSize: true, width: 20, height: 10 })
  })
  it('counts differing pixels over the whole image', () => {
    const one = png(20, 10, (x, y) => (x === 0 && y === 0 ? [0, 0, 0] : [255, 255, 255]))
    expect(compareShots(png(20, 10), one, DIFF).ratio).toBeCloseTo(1 / 200, 6)
  })
  it('treats the missing part of a shorter image as different', () => {
    const result = compareShots(png(20, 10), png(20, 5), DIFF)
    expect(result.sameSize).toBe(false)
    expect(result.height).toBe(10)
    expect(result.ratio).toBeCloseTo(0.5, 6)
  })
  it('counts a height difference of one pixel as the same size, and two pixels as a different size', () => {
    expect(compareShots(png(20, 10), png(20, 9), DIFF).sameSize).toBe(true)
    expect(compareShots(png(20, 10), png(20, 8), DIFF).sameSize).toBe(false)
    expect(compareShots(png(20, 10), png(21, 10), DIFF).sameSize).toBe(false)
  })
})

describe.runIf(hasLegacy)('legacy site', () => {
  let base = ''
  const server = createLegacyServer(LEGACY)
  beforeAll(async () => {
    await new Promise<void>((resolve) => server.listen(0, resolve))
    base = `http://localhost:${(server.address() as AddressInfo).port}`
  })
  afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())))

  it('lists the 73 legacy pages', () => {
    const paths = legacyUrlPaths(LEGACY)
    expect(paths).toHaveLength(73)
    expect(paths).toContain('/')
    expect(paths).toContain('/coolyag/cn/position/armpits/')
  })
  it('serves index.html for a folder path and files with Thai names', async () => {
    const page = await fetch(`${base}/promotion/`)
    expect(page.status).toBe(200)
    expect(await page.text()).toContain('promotion-list')
    expect((await fetch(`${base}/assets/images/th/promotion/${encodeURIComponent('02_หัตถการยอดฮิต-TH-030426.webp')}`)).status).toBe(200)
  })
  it('answers 404 for missing files and paths that leave the folder', async () => {
    expect((await fetch(`${base}/nope/`)).status).toBe(404)
    expect((await fetch(`${base}/%2e%2e/%2e%2e/Windows/win.ini`)).status).toBe(404)
  })
})
