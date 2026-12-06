import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import pixelmatch from 'pixelmatch'
import { PNG } from 'pngjs'

/** pixelmatch colour distance (0 to 1) above which a pixel counts as different. */
export const PIXEL_THRESHOLD = 0.2
/** Largest share of different pixels a page may have to pass. */
export const MAX_DIFF_RATIO = 0.01

export type Comparison = { ratio: number; sameSize: boolean; width: number; height: number }

/** Copies `source` onto a `width` x `height` canvas filled with an opaque `fill` colour. */
function padTo(source: PNG, width: number, height: number, fill: [number, number, number]): PNG {
  if (source.width === width && source.height === height) return source
  const canvas = new PNG({ width, height })
  for (let i = 0; i < width * height; i++) {
    canvas.data[i * 4] = fill[0]
    canvas.data[i * 4 + 1] = fill[1]
    canvas.data[i * 4 + 2] = fill[2]
    canvas.data[i * 4 + 3] = 255
  }
  PNG.bitblt(source, canvas, 0, 0, source.width, source.height, 0, 0)
  return canvas
}

/**
 * Compares two screenshots pixel by pixel and writes the difference image to `diffFile`.
 * Images of different size are compared over the largest area; the part one of them lacks counts as different
 * (each image is padded with its own colour, so the part both lack counts as different too).
 * `sameSize` allows a height difference of 1 px: the legacy Isotope places cards at fractional positions, so a row of
 * cards can end 1 px apart from the app's.
 */
export function compareShots(legacy: Buffer, app: Buffer, diffFile: string): Comparison {
  const a = PNG.sync.read(legacy)
  const b = PNG.sync.read(app)
  const width = Math.max(a.width, b.width)
  const height = Math.max(a.height, b.height)
  const left = padTo(a, width, height, [255, 0, 255])
  const right = padTo(b, width, height, [0, 255, 255])
  const diff = new PNG({ width, height })
  const different = pixelmatch(left.data, right.data, diff.data, width, height, { threshold: PIXEL_THRESHOLD })
  mkdirSync(path.dirname(diffFile), { recursive: true })
  writeFileSync(diffFile, PNG.sync.write(diff))
  return { ratio: different / (width * height), sameSize: a.width === b.width && Math.abs(a.height - b.height) <= 1, width, height }
}

export type PairRecord = {
  name: string
  urlPath: string
  width: number
  state?: string
  ratio: number
  sameSize: boolean
  /** Size of the compared area, in pixels. */
  pixels: { width: number; height: number }
  maxRatio: number
  passed: boolean
  diffImage: string
}

/** Where the difference images and `summary.json` go. */
export const VISUAL_DIR = path.resolve('test-results/visual')
const SUMMARY_FILE = path.join(VISUAL_DIR, 'summary.json')

/** The diff image file of a pair: `home-1440.png`, `coolyag-knowledge-slide4-390.png`. */
export function diffFileFor(urlPath: string, width: number, state?: string): string {
  const slug = urlPath.split('/').filter(Boolean).join('-') || 'home'
  return path.join(VISUAL_DIR, `${[slug, state].filter(Boolean).join('-')}-${width}.png`)
}

export function readSummary(): PairRecord[] {
  try {
    return JSON.parse(readFileSync(SUMMARY_FILE, 'utf8')) as PairRecord[]
  } catch {
    return []
  }
}

/** Adds (or replaces) a pair in `summary.json`. A run has one worker, so reading and rewriting the file is safe. */
export function recordPair(record: PairRecord): void {
  const rest = readSummary().filter((item) => item.name !== record.name)
  mkdirSync(VISUAL_DIR, { recursive: true })
  writeFileSync(SUMMARY_FILE, JSON.stringify([...rest, record], null, 2))
}

export function resetSummary(): void {
  mkdirSync(VISUAL_DIR, { recursive: true })
  writeFileSync(SUMMARY_FILE, '[]')
}
