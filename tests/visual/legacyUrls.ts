import { classifyLegacyPath, findBookDirs, findLegacyPages } from '@/migration/legacy/paths'

/** The URL path of every page of the legacy site under `root` (`/`, `/promotion/`, ...), sorted. */
export function legacyUrlPaths(root: string): string[] {
  const files = findLegacyPages(root)
  const bookDirs = findBookDirs(root, files)
  return files.map((file) => classifyLegacyPath(file, bookDirs).urlPath).sort()
}
