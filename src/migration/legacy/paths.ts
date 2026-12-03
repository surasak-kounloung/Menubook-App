import fs from 'node:fs'
import path from 'node:path'

import { DEFAULT_LOCALE, LOCALES, parsePath } from '@/lib/urls'
import { detectKind } from './parseCommon'
import type { LegacyPageRef } from './types'

/** Folders inside the legacy root that hold no pages of the site (the app itself, shared files, tooling). */
const SKIPPED_DIRS = new Set(['menubook-app', 'assets', 'node_modules'])
const LOCALE_DIRS = new Set<string>(LOCALES.filter((l) => l !== DEFAULT_LOCALE))

/** Every `index.html` under `legacyRoot`, as POSIX paths from the root, sorted. */
export function findLegacyPages(legacyRoot: string): string[] {
  const found: string[] = []
  const walk = (dir: string, segments: string[]) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (entry.name.startsWith('.') || SKIPPED_DIRS.has(entry.name)) continue
        walk(path.join(dir, entry.name), [...segments, entry.name])
      } else if (entry.isFile() && entry.name === 'index.html') {
        found.push([...segments, entry.name].join('/'))
      }
    }
  }
  walk(legacyRoot, [])
  return found.sort()
}

/** Reads book, language and page path from the location of a page, as the app's URL scheme does. */
export function classifyLegacyPath(relFile: string, bookDirs: string[]): LegacyPageRef {
  const segments = relFile.split('/').filter(Boolean)
  if (segments.pop() !== 'index.html') throw new Error(`not an index.html page: ${relFile}`)
  const { bookSlug, locale, pagePath } = parsePath(segments, bookDirs)
  const urlPath = segments.length ? `/${segments.join('/')}/` : '/'
  return { relFile, urlPath, bookDir: bookSlug, locale, pagePath }
}

/** First-level folders (other than the language folders) whose own `index.html` is a home page. */
export function findBookDirs(legacyRoot: string, relFiles: string[]): string[] {
  return relFiles
    .map((relFile) => relFile.split('/'))
    .filter((segments) => segments.length === 2 && segments[1] === 'index.html' && !LOCALE_DIRS.has(segments[0]))
    .map(([dir]) => dir)
    .filter((dir) => detectKind(fs.readFileSync(path.join(legacyRoot, dir, 'index.html'), 'utf8'))?.kind === 'home')
    .sort()
}
