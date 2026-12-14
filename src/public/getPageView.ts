import config from '@payload-config'
import { getPayload } from 'payload'
import { cache } from 'react'

import { homePathOf } from '@/lib/urls'

import { loadPageView } from './pageView'
import { loadBooks } from './siteIndex'
import type { PageView } from './types'

/** The URL segments as text; null when one of them is not valid percent-encoding. */
function decodeSegments(rawSegments: string[]): string[] | null {
  try {
    return rawSegments.map((segment) => decodeURIComponent(segment))
  } catch {
    return null
  }
}

// cache() matches its arguments by identity, and the layout, the page and their metadata functions each get their own
// params array: the segments are passed as one string so that they all share one read per request.
const viewOfSegments = cache(async (segmentsJson: string): Promise<PageView | null> => {
  const segments = decodeSegments(JSON.parse(segmentsJson) as string[])
  if (!segments) return null
  return loadPageView(await getPayload({ config }), segments)
})

/** Server only: the page of a public URL from the route's raw (percent-encoded) segments, read once per request. */
export const getPageView = (rawSegments: string[]): Promise<PageView | null> => viewOfSegments(JSON.stringify(rawSegments))

/** Server only: the home that a URL without a page leads back to, from the route's raw segments. */
export async function getHomePath(rawSegments: string[]): Promise<string> {
  const books = await loadBooks(await getPayload({ config }))
  return homePathOf(
    decodeSegments(rawSegments) ?? [],
    books.filter((book) => !book.isRoot).map((book) => book.slug),
  )
}
