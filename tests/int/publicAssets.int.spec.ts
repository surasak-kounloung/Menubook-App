import { existsSync } from 'node:fs'
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { stylesheetsFor, viewportFor, type StyleKind } from '@/public/head'

const PUBLIC = path.resolve('public')
const LEGACY = path.resolve('..')
const hasLegacy = existsSync(path.join(LEGACY, 'assets', 'css', 'main.css'))
// The app's own files: not copied from the legacy site, or replaced on purpose.
const NEW_FILES = [
  'css/app.css',
  'css/carousel.css',
  'css/not-found.css',
  // The icon of every page (src/lib/favicon.ts) and the back office logo, both given by V Square (2026-12-08).
  'images/favicon-vsq.ico',
  'images/logo-vsq.png',
  // The back office font (src/app/(payload)/custom.scss), not part of the legacy site.
  'fonts/noto-sans-thai/OFL.txt',
  'fonts/noto-sans-thai/noto-sans-thai-latin-ext-wght-normal.woff2',
  'fonts/noto-sans-thai/noto-sans-thai-latin-wght-normal.woff2',
  'fonts/noto-sans-thai/noto-sans-thai-thai-wght-normal.woff2',
]

async function listFiles(dir: string, prefix = ''): Promise<string[]> {
  const out: string[] = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name
    if (entry.isDirectory()) out.push(...(await listFiles(path.join(dir, entry.name), rel)))
    else out.push(rel)
  }
  return out
}

describe('legacy assets', () => {
  it.runIf(hasLegacy)('every copied file is byte-identical to the legacy file', async () => {
    const copied = (await listFiles(path.join(PUBLIC, 'assets'))).filter((rel) => !NEW_FILES.includes(rel))
    expect(copied.length).toBeGreaterThan(80)
    for (const rel of copied) {
      expect(await readFile(path.join(PUBLIC, 'assets', rel)), rel).toEqual(await readFile(path.join(LEGACY, 'assets', rel)))
    }
  })

  it('does not ship flickity.min.css', () => {
    expect(existsSync(path.join(PUBLIC, 'assets', 'css', 'flickity.min.css'))).toBe(false)
  })

  it('every url() in the served CSS points at a served file', async () => {
    const cssFiles = (await listFiles(path.join(PUBLIC, 'assets', 'css'))).filter((rel) => rel.endsWith('.css'))
    for (const rel of cssFiles) {
      const css = await readFile(path.join(PUBLIC, 'assets', 'css', rel), 'utf8')
      for (const [, raw] of css.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)) {
        const target = path.resolve(PUBLIC, 'assets', 'css', raw.replace(/[?#].*$/, ''))
        expect(existsSync(target), `${rel} → ${raw}`).toBe(true)
      }
    }
  })
})

describe('stylesheetsFor', () => {
  const css = (name: string) => `/assets/css/${name}.css`
  const expected: Record<StyleKind, string[]> = {
    'home-main': [css('fonts'), css('carousel'), css('main'), css('home'), css('app')],
    'home-coolyag': [css('fonts'), css('main'), css('home-yag'), css('app')],
    'home-picolaser': [css('fonts'), css('main'), css('home-picolaser'), css('app')],
    slides: [css('fonts'), css('carousel'), css('main'), css('promotion'), css('app')],
    reviews: [css('fonts'), css('main'), css('reviews'), css('app')],
    position: [css('fonts'), css('main'), css('position'), css('app')],
    form: [css('fonts'), css('main'), css('app')],
    'not-found': [css('fonts'), css('main'), css('not-found'), css('app')],
  }

  it('links the legacy files of each page type in the legacy order, carousel.css in place of flickity.min.css, app.css last', () => {
    for (const [kind, files] of Object.entries(expected)) expect(stylesheetsFor(kind as StyleKind), kind).toEqual(files)
  })

  it('every linked file exists', () => {
    for (const files of Object.values(expected)) for (const href of files) expect(existsSync(path.join(PUBLIC, href)), href).toBe(true)
  })
})

describe('viewportFor', () => {
  it('turns off zoom on slide pages only, like the legacy viewport meta', () => {
    expect(viewportFor('slides')).toEqual({ width: 'device-width', initialScale: 1, userScalable: false })
    expect(viewportFor('home-main')).toEqual({ width: 'device-width', initialScale: 1 })
    expect(viewportFor('reviews')).toEqual({ width: 'device-width', initialScale: 1 })
  })
})
