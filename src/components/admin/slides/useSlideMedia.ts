'use client'

import { useEffect, useRef, useState } from 'react'

import { mediaBatchUrl } from '@/lib/admin/slideCards'
import type { Media } from '@/payload-types'

/**
 * The media documents of the slides, keyed by `String(id)`. Each change of the id set makes at most one request,
 * for the ids not loaded or requested yet; a failed request is retried at the next change.
 */
export function useSlideMedia(ids: (number | string)[]): Map<string, Media> {
  const [media, setMedia] = useState<Map<string, Media>>(() => new Map())
  const requested = useRef<Set<string>>(new Set())
  const idSet = [...new Set(ids.map(String))].join(',')

  useEffect(() => {
    const missing = idSet.split(',').filter((id) => id !== '' && !requested.current.has(id))
    const url = mediaBatchUrl(missing)
    if (!url) return
    for (const id of missing) requested.current.add(id)

    // No abort on cleanup: the answer is kept whenever it comes, so React's double effect run in development
    // does not cost a second request.
    fetch(url, { credentials: 'include' })
      .then(async (response) => {
        if (!response.ok) throw new Error(`media ${response.status}`)
        const { docs } = (await response.json()) as { docs: Media[] }
        setMedia((previous) => {
          const next = new Map(previous)
          for (const doc of docs) next.set(String(doc.id), doc)
          return next
        })
      })
      .catch(() => {
        for (const id of missing) requested.current.delete(id)
      })
  }, [idSet])

  return media
}
